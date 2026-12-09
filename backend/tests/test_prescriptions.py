"""Testes do Módulo 5: Receita Digital Assinada e Adaptador ICP-Brasil (RN-50..55, RN-01, RN-04)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from tests.conftest import auth_headers


def _weekday_brt(days_offset: int, hour: int = 11) -> datetime:
    brt = timezone(timedelta(hours=-3))
    dt = (datetime.now(brt) + timedelta(days=days_offset)).replace(
        hour=hour, minute=0, second=0, microsecond=0
    )
    while dt.weekday() >= 5:
        dt += timedelta(days=1)
    return dt.astimezone(timezone.utc)


@pytest.mark.asyncio
async def test_prescription_lifecycle_signature_immutability_correction_and_public_verify(client, fake_db):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica Receita",
            "clinic_name": "Clínica Receita",
            "user_name": "Gestor",
            "email": "gestor@receita.com.br",
            "password": "SenhaForte@123",
        },
    )
    gestor_token = reg.json()["access_token"]
    clinic_id = reg.json()["user"]["clinics"][0]["clinic_id"]

    doc1 = (
        await client.post(
            "/api/v1/doctors",
            headers=auth_headers(gestor_token, clinic_id),
            json={
                "name": "Dr. Felipe Rocha",
                "crm": "300001",
                "crm_uf": "RS",
                "specialty": "Clínica Médica",
                "email": "felipe@receita.com.br",
                "password": "SenhaForte@123",
            },
        )
    ).json()

    await client.post(
        "/api/v1/doctors",
        headers=auth_headers(gestor_token, clinic_id),
        json={
            "name": "Dra. Bruna",
            "crm": "300002",
            "crm_uf": "RS",
            "specialty": "Pediatria",
            "email": "bruna@receita.com.br",
            "password": "SenhaForte@123",
        },
    )

    doc1_token = (
        await client.post("/api/v1/auth/login", json={"email": "felipe@receita.com.br", "password": "SenhaForte@123"})
    ).json()["access_token"]
    doc2_token = (
        await client.post("/api/v1/auth/login", json={"email": "bruna@receita.com.br", "password": "SenhaForte@123"})
    ).json()["access_token"]

    patient = (
        await client.post(
            "/api/v1/patients",
            headers=auth_headers(gestor_token, clinic_id),
            json={"name": "Marcos Pereira", "cpf": "52998224725", "phone": "(51) 98888-1234"},
        )
    ).json()

    appt = (
        await client.post(
            "/api/v1/appointments",
            headers=auth_headers(gestor_token, clinic_id),
            json={
                "doctor_id": doc1["id"],
                "patient_id": patient["id"],
                "start_time": _weekday_brt(2, 11).isoformat(),
            },
        )
    ).json()

    # RN-51: outro médico não pode emitir receita para a consulta do Dr. Felipe -> 403
    wrong_author = await client.post(
        "/api/v1/prescriptions",
        headers=auth_headers(doc2_token, clinic_id),
        json={
            "appointment_id": appt["id"],
            "items": [{"medication": "Paracetamol 750mg", "dosage": "1 cp 8/8h", "quantity": "1 caixa"}],
        },
    )
    assert wrong_author.status_code == 403

    # RN-50: médico autor cria rascunho de receita
    draft = await client.post(
        "/api/v1/prescriptions",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "appointment_id": appt["id"],
            "items": [
                {
                    "medication": "Amoxicilina 500mg cápsula",
                    "dosage": "Tomar 1 cápsula a cada 8 horas por 7 dias",
                    "quantity": "21 cápsulas",
                }
            ],
        },
    )
    assert draft.status_code == 201
    p1_id = draft.json()["id"]
    assert draft.json()["status"] == "RASCUNHO"
    assert draft.json()["doctor_crm"] == "300001"
    assert draft.json()["doctor_crm_uf"] == "RS"

    # RN-53: receita sem assinatura NÃO pode ser disponibilizada ao paciente -> 422
    unsigned_doc = await client.get(
        f"/api/v1/prescriptions/{p1_id}/patient-document",
        headers=auth_headers(doc1_token, clinic_id),
    )
    assert unsigned_doc.status_code == 422

    # RN-52: assina receita via camada ICP-Brasil isolada
    signed = await client.post(
        f"/api/v1/prescriptions/{p1_id}/sign",
        headers=auth_headers(doc1_token, clinic_id),
    )
    assert signed.status_code == 200
    s1 = signed.json()
    assert s1["status"] == "ASSINADA"
    assert s1["signature_provider"] == "mock_icp_brasil"
    assert s1["verification_code"].startswith("CM-")
    assert s1["content_hash"]

    # RN-53: agora assinada, pode ser disponibilizada ao paciente
    patient_doc = await client.get(
        f"/api/v1/prescriptions/{p1_id}/patient-document",
        headers=auth_headers(doc1_token, clinic_id),
    )
    assert patient_doc.status_code == 200

    # RN-54: receita assinada é imutável -> tentativa de PUT retorna 409
    immutable = await client.put(
        f"/api/v1/prescriptions/{p1_id}",
        headers=auth_headers(doc1_token, clinic_id),
        json={"items": [{"medication": "Outro", "dosage": "1x", "quantity": "1"}]},
    )
    assert immutable.status_code == 409

    # RN-55: verificação pública de autenticidade
    verify_1 = await client.get(f"/api/v1/public/prescriptions/verify/{s1['verification_code']}")
    assert verify_1.status_code == 200
    assert verify_1.json()["valid"] is True
    assert verify_1.json()["status"] == "ASSINADA"
    assert verify_1.json()["doctor_crm"] == "300001"

    # RN-54: correção gera nova receita vinculada à anterior
    corr = await client.post(
        f"/api/v1/prescriptions/{p1_id}/correct",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "items": [
                {
                    "medication": "Amoxicilina 500mg cápsula",
                    "dosage": "Tomar 1 cápsula a cada 8 horas por 10 dias",
                    "quantity": "30 cápsulas",
                }
            ]
        },
    )
    assert corr.status_code == 201
    p2_id = corr.json()["id"]
    assert corr.json()["supersedes_id"] == p1_id

    # Assinar correção marca a anterior como SUBSTITUIDA mantendo ambas preservadas
    s2 = (
        await client.post(
            f"/api/v1/prescriptions/{p2_id}/sign",
            headers=auth_headers(doc1_token, clinic_id),
        )
    ).json()
    assert s2["status"] == "ASSINADA"

    verify_old = await client.get(f"/api/v1/public/prescriptions/verify/{s1['verification_code']}")
    assert verify_old.status_code == 200
    assert verify_old.json()["valid"] is True
    assert verify_old.json()["status"] == "SUBSTITUIDA"
    assert verify_old.json()["superseded_by_verification_code"] == s2["verification_code"]

    # RN-01: auditoria registrou CREATE, SIGN, SUPERSEDE, READ, VERIFY
    logs = (
        await client.get(
            "/api/v1/audit-logs",
            params={"entity_type": "PRESCRIPTION"},
            headers=auth_headers(gestor_token, clinic_id),
        )
    ).json()
    actions = {log["action"] for log in logs}
    assert {"CREATE", "SIGN", "SUPERSEDE", "READ", "VERIFY"}.issubset(actions)

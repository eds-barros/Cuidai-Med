"""Testes do Módulo 6: Prontuário Eletrônico Mínimo (RN-60..64, RN-01, RN-02, RN-12, RN-13)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from tests.conftest import auth_headers


def _weekday_brt(days_offset: int, hour: int = 10) -> datetime:
    brt = timezone(timedelta(hours=-3))
    dt = (datetime.now(brt) + timedelta(days=days_offset)).replace(
        hour=hour, minute=0, second=0, microsecond=0
    )
    while dt.weekday() >= 5:
        dt += timedelta(days=-1 if days_offset <= 0 else 1)
    return dt.astimezone(timezone.utc)


@pytest.mark.asyncio
async def test_medical_record_rules_versioning_rbac_encryption_and_audit(client, fake_db):
    # Setup: Gestor, Médico 1 (autor), Médico 2 (mesma clínica), Secretária
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica Prontuário",
            "clinic_name": "Clínica Prontuário",
            "user_name": "Gestor",
            "email": "gestor@pront.com.br",
            "password": "SenhaForte@123",
        },
    )
    gestor_token = reg.json()["access_token"]
    clinic_id = reg.json()["user"]["clinics"][0]["clinic_id"]

    # Médico 1
    d1 = await client.post(
        "/api/v1/doctors",
        headers=auth_headers(gestor_token, clinic_id),
        json={
            "name": "Dr. Autor",
            "crm": "200001",
            "crm_uf": "SP",
            "specialty": "Clínica Médica",
            "email": "autor@pront.com.br",
            "password": "SenhaForte@123",
        },
    )
    doc1_id = d1.json()["id"]

    # Médico 2
    await client.post(
        "/api/v1/doctors",
        headers=auth_headers(gestor_token, clinic_id),
        json={
            "name": "Dra. Colega",
            "crm": "200002",
            "crm_uf": "SP",
            "specialty": "Cardiologia",
            "email": "colega@pront.com.br",
            "password": "SenhaForte@123",
        },
    )

    # Secretária
    await client.post(
        "/api/v1/clinics/current/members",
        headers=auth_headers(gestor_token, clinic_id),
        json={
            "name": "Recepção",
            "email": "sec@pront.com.br",
            "password": "SenhaForte@123",
            "role": "SECRETARIA",
        },
    )

    doc1_token = (
        await client.post("/api/v1/auth/login", json={"email": "autor@pront.com.br", "password": "SenhaForte@123"})
    ).json()["access_token"]
    doc2_token = (
        await client.post("/api/v1/auth/login", json={"email": "colega@pront.com.br", "password": "SenhaForte@123"})
    ).json()["access_token"]
    sec_token = (
        await client.post("/api/v1/auth/login", json={"email": "sec@pront.com.br", "password": "SenhaForte@123"})
    ).json()["access_token"]

    patient = (
        await client.post(
            "/api/v1/patients",
            headers=auth_headers(sec_token, clinic_id),
            json={"name": "Paciente Clínico", "cpf": "52998224725", "phone": "(11) 97777-8888"},
        )
    ).json()

    # Cria consulta AGENDADA
    appt = (
        await client.post(
            "/api/v1/appointments",
            headers=auth_headers(sec_token, clinic_id),
            json={
                "doctor_id": doc1_id,
                "patient_id": patient["id"],
                "start_time": _weekday_brt(-1, 10).isoformat(),
            },
        )
    ).json()

    # RN-60: tentar criar prontuário antes de status REALIZADA -> 422
    before_done = await client.post(
        "/api/v1/medical-records",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "appointment_id": appt["id"],
            "content": {"chief_complaint": "Dor", "clinical_notes": "Inicial"},
        },
    )
    assert before_done.status_code == 422

    # Marca consulta como REALIZADA
    await client.patch(
        f"/api/v1/appointments/{appt['id']}/status",
        headers=auth_headers(doc1_token, clinic_id),
        json={"status": "REALIZADA"},
    )

    # RN-12: Médico 2 não pode criar prontuário da consulta do Médico 1 -> 403
    wrong_doc = await client.post(
        "/api/v1/medical-records",
        headers=auth_headers(doc2_token, clinic_id),
        json={
            "appointment_id": appt["id"],
            "content": {"chief_complaint": "Dor", "clinical_notes": "Outro médico"},
        },
    )
    assert wrong_doc.status_code == 403

    # RN-12 & RN-13: Secretária e Gestor não podem criar prontuário -> 403
    for tok in (sec_token, gestor_token):
        r = await client.post(
            "/api/v1/medical-records",
            headers=auth_headers(tok, clinic_id),
            json={
                "appointment_id": appt["id"],
                "content": {"chief_complaint": "Dor", "clinical_notes": "Sem permissão"},
            },
        )
        assert r.status_code == 403

    # Médico autor cria versão 1 do prontuário
    created = await client.post(
        "/api/v1/medical-records",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "appointment_id": appt["id"],
            "content": {
                "chief_complaint": "Tosse seca há 5 dias",
                "clinical_notes": "Ausculta pulmonar limpa.",
                "assessment": "IVAS viral",
                "plan": "Hidratação e sintomáticos",
            },
        },
    )
    assert created.status_code == 201
    record_id = created.json()["id"]
    assert created.json()["current_version"] == 1

    # RN-02: conteúdo clínico criptografado em repouso
    assert fake_db.medicalrecordversion.rows[0]["contentEncrypted"].startswith("v1:")
    assert "Tosse seca" not in fake_db.medicalrecordversion.rows[0]["contentEncrypted"]

    # RN-62: Médico 2 não pode editar prontuário do Médico 1 -> 403
    other_edit = await client.put(
        f"/api/v1/medical-records/{record_id}",
        headers=auth_headers(doc2_token, clinic_id),
        json={
            "content": {"chief_complaint": "Alterado", "clinical_notes": "Indevido"},
            "change_reason": "Teste",
        },
    )
    assert other_edit.status_code == 403

    # RN-62 & RN-63: Médico autor edita, gerando versão 2 e preservando versão 1 com autoria e data
    updated = await client.put(
        f"/api/v1/medical-records/{record_id}",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "content": {
                "chief_complaint": "Tosse seca há 5 dias + febre baixa",
                "clinical_notes": "Ausculta pulmonar limpa. Solicitado hemograma.",
                "assessment": "IVAS viral",
                "plan": "Hidratação, sintomáticos e reavaliação",
            },
            "change_reason": "Complementação de anamnese",
        },
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["current_version"] == 2
    assert len(body["versions"]) == 2
    assert body["versions"][0]["content"]["chief_complaint"] == "Tosse seca há 5 dias"
    assert body["versions"][1]["change_reason"] == "Complementação de anamnese"

    # RN-64: Outro médico da mesma clínica pode LER o histórico cronológico (RN-61)
    timeline_doc2 = await client.get(
        f"/api/v1/medical-records/patient/{patient['id']}/timeline",
        headers=auth_headers(doc2_token, clinic_id),
    )
    assert timeline_doc2.status_code == 200
    assert len(timeline_doc2.json()["entries"]) == 1
    assert timeline_doc2.json()["entries"][0]["medical_record"]["current_version"] == 2

    # RN-13 & RN-64: Secretária e Gestor BLOQUEADOS na leitura do prontuário -> 403
    for tok in (sec_token, gestor_token):
        blocked = await client.get(
            f"/api/v1/medical-records/{record_id}",
            headers=auth_headers(tok, clinic_id),
        )
        assert blocked.status_code == 403
        blocked_tl = await client.get(
            f"/api/v1/medical-records/patient/{patient['id']}/timeline",
            headers=auth_headers(tok, clinic_id),
        )
        assert blocked_tl.status_code == 403

    # RN-01: Auditoria registrou CREATE, UPDATE e READ no prontuário
    logs = (
        await client.get(
            "/api/v1/audit-logs",
            params={"entity_type": "MEDICAL_RECORD"},
            headers=auth_headers(gestor_token, clinic_id),
        )
    ).json()
    actions = {log["action"] for log in logs}
    assert {"CREATE", "UPDATE", "READ"}.issubset(actions)

    # PEP completo: resumo longitudinal (problemas/alergias/intervenções), atestado, exames e encaminhamento
    summary_put = await client.put(
        f"/api/v1/medical-records/patient/{patient['id']}/summary",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "blood_type": "A+",
            "problems": [{"name": "Hipertensão arterial", "code": "I10", "status": "ATIVO"}],
            "allergies": [{"substance": "Dipirona", "reaction": "Rash cutâneo", "severity": "GRAVE"}],
            "current_interventions": [{"name": "Losartana 50mg", "type": "MEDICAMENTO", "dosage_or_frequency": "1x/dia"}],
            "clinical_background": "Sem cirurgias prévias.",
        },
    )
    assert summary_put.status_code == 200
    assert summary_put.json()["version"] == 1
    assert summary_put.json()["summary"]["allergies"][0]["substance"] == "Dipirona"

    # Atestado médico emitido pelo médico (criptografado em repouso)
    doc_emit = await client.post(
        f"/api/v1/medical-records/patient/{patient['id']}/documents",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "appointment_id": appt["id"],
            "document_type": "ATESTADO_MEDICO",
            "title": "Atestado de Afastamento",
            "body_text": "Atesto necessidade de repouso domiciliar por 2 dias.",
            "days_off": 2,
            "cid_code": "J06.9",
            "cid_authorized": True,
        },
    )
    assert doc_emit.status_code == 201
    assert doc_emit.json()["cid_code"] == "J06.9"
    assert fake_db.clinicaldocument.rows[0]["contentEncrypted"].startswith("v1:")

    # Solicitação de exames complementares
    exam_req = await client.post(
        f"/api/v1/medical-records/patient/{patient['id']}/exam-requests",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "appointment_id": appt["id"],
            "urgency": "ROTINA",
            "clinical_indication": "Avaliação infecciosa",
            "exams": [{"name": "Hemograma Completo", "preparation_notes": "Jejum 8h"}],
        },
    )
    assert exam_req.status_code == 201
    assert len(exam_req.json()["exams"]) == 1

    # Encaminhamento para rede de atenção à saúde
    ref = await client.post(
        f"/api/v1/medical-records/patient/{patient['id']}/referrals",
        headers=auth_headers(doc1_token, clinic_id),
        json={
            "appointment_id": appt["id"],
            "target_specialty": "Pneumologia",
            "target_service": "Ambulatório de Especialidades Regional",
            "priority": "PRIORITARIO",
            "reason": "Tosse persistente para investigação",
            "clinical_summary": "Tosse seca há 5 dias, sem melhora inicial.",
            "diagnostic_hypothesis": "IVAS / Hiperreatividade brônquica",
        },
    )
    assert ref.status_code == 201
    assert ref.json()["target_specialty"] == "Pneumologia"

    # Secretária e Gestor bloqueados também nos novos recursos do PEP (RN-13 / RN-64)
    for tok in (sec_token, gestor_token):
        assert (
            await client.get(
                f"/api/v1/medical-records/patient/{patient['id']}/summary",
                headers=auth_headers(tok, clinic_id),
            )
        ).status_code == 403
        assert (
            await client.get(
                f"/api/v1/medical-records/patient/{patient['id']}/documents",
                headers=auth_headers(tok, clinic_id),
            )
        ).status_code == 403
        assert (
            await client.get(
                f"/api/v1/medical-records/patient/{patient['id']}/exam-requests",
                headers=auth_headers(tok, clinic_id),
            )
        ).status_code == 403
        assert (
            await client.get(
                f"/api/v1/medical-records/patient/{patient['id']}/referrals",
                headers=auth_headers(tok, clinic_id),
            )
        ).status_code == 403

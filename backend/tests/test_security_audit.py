"""Suíte de testes automatizados de segurança (OWASP, LGPD, Multi-clínica RN-00, RBAC e Sessão)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import jwt
import pytest

from app.core.config import Settings
from app.core.crypto import decrypt_text, encrypt_text
from tests.conftest import auth_headers


@pytest.mark.asyncio
async def test_security_headers_and_production_guard(client):
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert resp.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert "camera=()" in (resp.headers.get("permissions-policy") or "")
    assert resp.headers.get("cache-control") == "no-store"
    assert "default-src 'none'" in (resp.headers.get("content-security-policy") or "")

    # Produção com segredos padrão ou DEV_INMEMORY_DB deve falhar na inicialização
    insecure_prod = Settings(environment="production", dev_inmemory_db=True)
    with pytest.raises(RuntimeError, match="Configuração insegura em produção"):
        insecure_prod.validate_production_security()

    secure_prod = Settings(
        environment="production",
        dev_inmemory_db=False,
        jwt_secret_key="a" * 48,
        data_encryption_key="b" * 44,
        blind_index_key="c" * 32,
    )
    secure_prod.validate_production_security()


@pytest.mark.asyncio
async def test_jwt_tampering_and_crypto_integrity(client):
    # Token com algoritmo "none" ou assinatura inválida deve ser rejeitado
    unsigned = jwt.encode({"sub": "fake", "type": "access"}, "", algorithm="none")
    resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {unsigned}"})
    assert resp.status_code == 401

    wrong_key = jwt.encode(
        {"sub": "fake", "type": "access", "exp": 4102444800},
        "wrong-secret-key-0000000000000000000",
        algorithm="HS256",
    )
    resp2 = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {wrong_key}"})
    assert resp2.status_code == 401

    # AES-256-GCM: nonces aleatórios e rejeição de adulteração
    c1 = encrypt_text("52998224725")
    c2 = encrypt_text("52998224725")
    assert c1 != c2
    assert decrypt_text(c1) == "52998224725"
    tampered = c1[:-4] + ("AAAA" if not c1.endswith("AAAA") else "BBBB")
    with pytest.raises(Exception):
        decrypt_text(tampered)


@pytest.mark.asyncio
async def test_refresh_token_reuse_detection_revokes_all_sessions(client, fake_db):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Sec Clinic",
            "clinic_name": "Sec Clinic",
            "user_name": "Gestor Sec",
            "email": "sec@reuse.com.br",
            "password": "SenhaForte@123",
        },
    )
    assert reg.status_code == 201
    rt1 = reg.json()["refresh_token"]

    # Rotação legítima: rt1 -> rt2
    r1 = await client.post("/api/v1/auth/refresh", json={"refresh_token": rt1})
    assert r1.status_code == 200
    rt2 = r1.json()["refresh_token"]

    # Reuso suspeito de rt1 já revogado: retorna 401 e invalida rt2 também
    reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": rt1})
    assert reuse.status_code == 401

    after_reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": rt2})
    assert after_reuse.status_code == 401


@pytest.mark.asyncio
async def test_login_rate_limiting_blocks_brute_force(client, fake_db):
    # 20 tentativas permitidas por minuto; a 21ª deve retornar 429 + Retry-After
    for _ in range(20):
        r = await client.post(
            "/api/v1/auth/login",
            json={"email": "inexistente@teste.com.br", "password": "wrong"},
        )
        assert r.status_code == 401

    blocked = await client.post(
        "/api/v1/auth/login",
        json={"email": "inexistente@teste.com.br", "password": "wrong"},
    )
    assert blocked.status_code == 429
    assert "retry-after" in blocked.headers


@pytest.mark.asyncio
async def test_rbac_idor_ownership_and_revocation_hardening(client, fake_db):
    # Clínica A (Gestor + Secretária + Médico A + Médico B)
    reg_a = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica A",
            "clinic_name": "Clínica A",
            "user_name": "Gestor A",
            "email": "gestor@a.com.br",
            "password": "SenhaForte@123",
        },
    )
    gestor_a_tok = reg_a.json()["access_token"]
    clinic_a = reg_a.json()["user"]["clinics"][0]["clinic_id"]
    h_gestor_a = auth_headers(gestor_a_tok, clinic_a)

    # Gestor único não pode se auto-rebaixar
    members = (await client.get("/api/v1/clinics/current/members", headers=h_gestor_a)).json()
    gestor_membership_id = members[0]["membership_id"]
    self_demote = await client.patch(
        f"/api/v1/clinics/current/members/{gestor_membership_id}",
        headers=h_gestor_a,
        json={"role": "SECRETARIA"},
    )
    assert self_demote.status_code == 422

    # Cria Secretária, Médico A e Médico B
    await client.post(
        "/api/v1/clinics/current/members",
        headers=h_gestor_a,
        json={
            "name": "Sec A",
            "email": "sec@a.com.br",
            "password": "SenhaForte@123",
            "role": "SECRETARIA",
        },
    )
    doc_a = (
        await client.post(
            "/api/v1/doctors",
            headers=h_gestor_a,
            json={
                "name": "Dr. A",
                "crm": "610001",
                "crm_uf": "SP",
                "specialty": "Cardiologia",
                "email": "dra@a.com.br",
                "password": "SenhaForte@123",
            },
        )
    ).json()
    doc_b = (
        await client.post(
            "/api/v1/doctors",
            headers=h_gestor_a,
            json={
                "name": "Dr. B",
                "crm": "610002",
                "crm_uf": "SP",
                "specialty": "Clínica Médica",
                "email": "drb@a.com.br",
                "password": "SenhaForte@123",
            },
        )
    ).json()

    sec_tok = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "sec@a.com.br", "password": "SenhaForte@123"},
        )
    ).json()["access_token"]
    h_sec_a = auth_headers(sec_tok, clinic_a)

    doc_a_login = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "dra@a.com.br", "password": "SenhaForte@123"},
        )
    ).json()
    h_doc_a = auth_headers(doc_a_login["access_token"], clinic_a)

    doc_b_login = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "drb@a.com.br", "password": "SenhaForte@123"},
        )
    ).json()
    h_doc_b = auth_headers(doc_b_login["access_token"], clinic_a)
    doc_b_refresh = doc_b_login["refresh_token"]

    # Cria paciente na Clínica A
    pat_a = (
        await client.post(
            "/api/v1/patients",
            headers=h_gestor_a,
            json={
                "name": "Paciente A",
                "cpf": "52998224725",
                "birth_date": "1985-06-10",
                "phone": "(11) 98888-7777",
            },
        )
    ).json()

    # 1. MEDICO não pode inativar paciente via PATCH is_active=False
    med_deact = await client.patch(
        f"/api/v1/patients/{pat_a['id']}",
        headers=h_doc_a,
        json={"is_active": False},
    )
    assert med_deact.status_code == 403

    # Cria consulta futura do Dr. A (próxima segunda às 10h BRT = 13h UTC)
    now_utc = datetime.now(timezone.utc)
    days_ahead = (7 - now_utc.weekday()) % 7 or 7
    next_mon = (now_utc + timedelta(days=days_ahead)).replace(
        hour=13, minute=0, second=0, microsecond=0
    )
    appt_a = (
        await client.post(
            "/api/v1/appointments",
            headers=h_gestor_a,
            json={
                "type": "CONSULTA",
                "doctor_id": doc_a["id"],
                "patient_id": pat_a["id"],
                "start_time": next_mon.isoformat(),
            },
        )
    ).json()

    # 2. Dr. B NÃO pode disparar lembrete na consulta do Dr. A
    rem_other = await client.post(
        f"/api/v1/appointments/{appt_a['id']}/send-reminder",
        headers=h_doc_b,
        json={"channel": "WHATSAPP"},
    )
    assert rem_other.status_code == 403

    # 3. Dr. A cria rascunho de receita; Secretária NÃO pode listar passando ?status=RASCUNHO (RN-53)
    rx = await client.post(
        "/api/v1/prescriptions",
        headers=h_doc_a,
        json={
            "appointment_id": appt_a["id"],
            "items": [
                {"medication": "Dipirona 500mg", "dosage": "1 cp 6/6h", "quantity": "1 caixa"}
            ],
        },
    )
    assert rx.status_code == 201
    sec_drafts = await client.get(
        "/api/v1/prescriptions?status=RASCUNHO", headers=h_sec_a
    )
    assert sec_drafts.status_code == 403

    # 4. Dr. A cria exame e encaminhamento; Dr. B NÃO pode cancelá-los
    exam_a = (
        await client.post(
            f"/api/v1/medical-records/patient/{pat_a['id']}/exam-requests",
            headers=h_doc_a,
            json={
                "urgency": "ROTINA",
                "clinical_indication": "Check-up",
                "exams": [{"name": "Hemograma completo"}],
            },
        )
    ).json()
    cancel_exam_b = await client.patch(
        f"/api/v1/medical-records/exam-requests/{exam_a['id']}/status",
        headers=h_doc_b,
        json={"status": "CANCELADO", "cancel_reason": "Tentativa indevida"},
    )
    assert cancel_exam_b.status_code == 403

    ref_a = (
        await client.post(
            f"/api/v1/medical-records/patient/{pat_a['id']}/referrals",
            headers=h_doc_a,
            json={
                "target_specialty": "Endocrinologia",
                "target_service": "Ambulatório",
                "priority": "ROTINA",
                "reason": "Avaliação tireoide",
                "clinical_summary": "TSH elevado em exame prévio.",
            },
        )
    ).json()
    cancel_ref_b = await client.patch(
        f"/api/v1/medical-records/referrals/{ref_a['id']}/status",
        headers=h_doc_b,
        json={"status": "CANCELADO", "cancel_reason": "Tentativa indevida"},
    )
    assert cancel_ref_b.status_code == 403

    # 5. Lançamento financeiro QUITADO não pode ser editado via PATCH
    fin = (
        await client.post(
            "/api/v1/financial/entries",
            headers=h_gestor_a,
            json={
                "type": "RECEBER",
                "category": "CONSULTA_PARTICULAR",
                "description": "Consulta quitada",
                "amount_cents": 25000,
                "due_date": date.today().isoformat(),
                "status": "QUITADO",
                "payment_method": "PIX",
            },
        )
    ).json()
    edit_settled = await client.patch(
        f"/api/v1/financial/entries/{fin['id']}",
        headers=h_gestor_a,
        json={"amount_cents": 100},
    )
    assert edit_settled.status_code == 422

    # 6. Inativar Dr. B revoga imediatamente clinicmembership e refresh token
    deact_b = await client.post(
        f"/api/v1/doctors/{doc_b['id']}/deactivate", headers=h_gestor_a
    )
    assert deact_b.status_code == 200
    doc_b_patients = await client.get("/api/v1/patients", headers=h_doc_b)
    assert doc_b_patients.status_code == 403
    doc_b_ref_attempt = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": doc_b_refresh}
    )
    assert doc_b_ref_attempt.status_code == 401

    # 7. Cross-tenant IDOR & FK injection: Clínica B não acessa nem vincula paciente da Clínica A
    reg_b = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica B",
            "clinic_name": "Clínica B",
            "user_name": "Gestor B",
            "email": "gestor@b.com.br",
            "password": "SenhaForte@123",
        },
    )
    clinic_b = reg_b.json()["user"]["clinics"][0]["clinic_id"]
    h_gestor_b = auth_headers(reg_b.json()["access_token"], clinic_b)

    idor_pat = await client.get(f"/api/v1/patients/{pat_a['id']}", headers=h_gestor_b)
    assert idor_pat.status_code == 404

    fk_inject_fin = await client.post(
        "/api/v1/financial/entries",
        headers=h_gestor_b,
        json={
            "type": "RECEBER",
            "category": "CONSULTA_PARTICULAR",
            "description": "Injeção FK",
            "amount_cents": 10000,
            "due_date": date.today().isoformat(),
            "patient_id": pat_a["id"],
        },
    )
    assert fk_inject_fin.status_code == 404

"""Testes do Dashboard Gerencial e Operacional (RN-00, RBAC, KPIs de Agenda, Financeiro e PEP)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import pytest

from tests.conftest import auth_headers


@pytest.mark.asyncio
async def test_dashboard_overview_rbac_metrics_and_multi_clinic_isolation(client, fake_db):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica Dashboard",
            "clinic_name": "Clínica Dashboard SP",
            "user_name": "Gestor Dash",
            "email": "gestor@dash.com.br",
            "password": "SenhaForte@123",
        },
    )
    assert reg.status_code == 201
    gestor_token = reg.json()["access_token"]
    clinic_id = reg.json()["user"]["clinics"][0]["clinic_id"]
    gestor_headers = auth_headers(gestor_token, clinic_id)

    # Cria Secretária e Médico
    await client.post(
        "/api/v1/clinics/current/members",
        headers=gestor_headers,
        json={
            "name": "Secretária Dash",
            "email": "sec@dash.com.br",
            "password": "SenhaForte@123",
            "role": "SECRETARIA",
        },
    )
    doc_resp = await client.post(
        "/api/v1/doctors",
        headers=gestor_headers,
        json={
            "name": "Dr. Dash",
            "crm": "512345",
            "crm_uf": "SP",
            "specialty": "Cardiologia",
            "email": "med@dash.com.br",
            "password": "SenhaForte@123",
        },
    )
    assert doc_resp.status_code == 201
    doctor_id = doc_resp.json()["id"]

    # Cria Paciente
    pat_resp = await client.post(
        "/api/v1/patients",
        headers=gestor_headers,
        json={
            "name": "Paciente Dashboard",
            "cpf": "39053344705",
            "phone": "(11) 99999-0001",
            "birth_date": "1990-04-10",
        },
    )
    assert pat_resp.status_code == 201
    patient_id = pat_resp.json()["id"]

    # Cria agendamento futuro (sem confirmação -> gera alerta)
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).replace(
        hour=14, minute=0, second=0, microsecond=0
    )
    appt_resp = await client.post(
        "/api/v1/appointments",
        headers=gestor_headers,
        json={
            "type": "CONSULTA",
            "doctor_id": doctor_id,
            "patient_id": patient_id,
            "start_time": tomorrow.isoformat(),
            "duration_minutes": 30,
        },
    )
    assert appt_resp.status_code == 201

    # Cria lançamentos financeiros: 1 a receber vencido + 1 a pagar quitado
    yesterday = date.today() - timedelta(days=1)
    r1 = await client.post(
        "/api/v1/financial/entries",
        headers=gestor_headers,
        json={
            "type": "RECEBER",
            "category": "CONSULTA_PARTICULAR",
            "description": "Consulta Cardiologia",
            "amount_cents": 35000,
            "due_date": yesterday.isoformat(),
        },
    )
    assert r1.status_code == 201

    p1 = await client.post(
        "/api/v1/financial/entries",
        headers=gestor_headers,
        json={
            "type": "PAGAR",
            "category": "MATERIAL_EXPEDIENTE",
            "description": "Papelaria",
            "amount_cents": 12000,
            "due_date": date.today().isoformat(),
            "status": "QUITADO",
            "payment_method": "PIX",
        },
    )
    assert p1.status_code == 201

    # 1. GESTOR: financeiro completo (receber + pagar), auditoria, sem clinical
    gestor_dash = await client.get(
        "/api/v1/dashboard/overview?days=30", headers=gestor_headers
    )
    assert gestor_dash.status_code == 200
    g_data = gestor_dash.json()
    assert g_data["role"] == "GESTOR"
    assert g_data["entities"]["active_patients"] == 1
    assert g_data["entities"]["active_doctors"] == 1
    assert g_data["agenda"]["period_total"] == 1
    assert g_data["agenda"]["unconfirmed_upcoming_count"] == 1
    assert g_data["financial"] is not None
    assert g_data["financial"]["can_view_payables"] is True
    assert g_data["financial"]["receivable_overdue_cents"] == 35000
    assert g_data["financial"]["payable_settled_cents"] == 12000
    assert g_data["clinical"] is None
    assert len(g_data["recent_audit"]) >= 1
    assert len(g_data["alerts"]) >= 2

    # 2. SECRETARIA: apenas contas a receber, sem pagar, sem clinical, sem auditoria
    sec_token = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "sec@dash.com.br", "password": "SenhaForte@123"},
        )
    ).json()["access_token"]
    sec_dash = await client.get(
        "/api/v1/dashboard/overview?days=30", headers=auth_headers(sec_token, clinic_id)
    )
    assert sec_dash.status_code == 200
    s_data = sec_dash.json()
    assert s_data["financial"] is not None
    assert s_data["financial"]["can_view_payables"] is False
    assert s_data["financial"]["payable_settled_cents"] is None
    assert s_data["financial"]["receivable_overdue_cents"] == 35000
    assert s_data["clinical"] is None
    assert s_data["recent_audit"] == []

    # 3. MEDICO: vê painel clinical, bloqueado no financeiro e auditoria
    med_token = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "med@dash.com.br", "password": "SenhaForte@123"},
        )
    ).json()["access_token"]
    med_dash = await client.get(
        "/api/v1/dashboard/overview?days=30", headers=auth_headers(med_token, clinic_id)
    )
    assert med_dash.status_code == 200
    m_data = med_dash.json()
    assert m_data["financial"] is None
    assert m_data["clinical"] is not None
    assert m_data["recent_audit"] == []

    # 4. RN-00: segunda clínica completamente isolada
    reg2 = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Outra Clínica",
            "clinic_name": "Outra Clínica RJ",
            "user_name": "Gestor Outro",
            "email": "outro@dash.com.br",
            "password": "SenhaForte@123",
        },
    )
    other_token = reg2.json()["access_token"]
    other_clinic_id = reg2.json()["user"]["clinics"][0]["clinic_id"]
    other_dash = await client.get(
        "/api/v1/dashboard/overview?days=30",
        headers=auth_headers(other_token, other_clinic_id),
    )
    assert other_dash.status_code == 200
    o_data = other_dash.json()
    assert o_data["entities"]["active_patients"] == 0
    assert o_data["agenda"]["period_total"] == 0
    assert o_data["financial"]["receivable_overdue_cents"] == 0

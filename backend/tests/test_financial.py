"""Testes do Módulo Financeiro: Contas a Receber, Contas a Pagar, RBAC, Multi-clínica (RN-00) e RN-03."""

from __future__ import annotations

from datetime import date, timedelta

import pytest

from tests.conftest import auth_headers


@pytest.mark.asyncio
async def test_financial_receivables_payables_rbac_summary_and_no_physical_delete(client, fake_db):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica Finanças",
            "clinic_name": "Clínica Finanças",
            "user_name": "Gestor Financeiro",
            "email": "gestor@fin.com.br",
            "password": "SenhaForte@123",
        },
    )
    gestor_token = reg.json()["access_token"]
    clinic_id = reg.json()["user"]["clinics"][0]["clinic_id"]
    gestor_headers = auth_headers(gestor_token, clinic_id)

    # Cria Secretária e Médico para validar RBAC
    await client.post(
        "/api/v1/clinics/current/members",
        headers=gestor_headers,
        json={
            "name": "Recepção",
            "email": "sec@fin.com.br",
            "password": "SenhaForte@123",
            "role": "SECRETARIA",
        },
    )
    await client.post(
        "/api/v1/doctors",
        headers=gestor_headers,
        json={
            "name": "Dr. Clínico",
            "crm": "400001",
            "crm_uf": "SP",
            "specialty": "Clínica Médica",
            "email": "med@fin.com.br",
            "password": "SenhaForte@123",
        },
    )
    sec_token = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "sec@fin.com.br", "password": "SenhaForte@123"},
        )
    ).json()["access_token"]
    med_token = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "med@fin.com.br", "password": "SenhaForte@123"},
        )
    ).json()["access_token"]

    today = date.today()

    # Médico não acessa financeiro -> 403
    med_denied = await client.get(
        "/api/v1/financial/entries", headers=auth_headers(med_token, clinic_id)
    )
    assert med_denied.status_code == 403

    # Secretária pode criar Conta a Receber (consulta particular / plano de saúde)
    rec1 = await client.post(
        "/api/v1/financial/entries",
        headers=auth_headers(sec_token, clinic_id),
        json={
            "type": "RECEBER",
            "category": "PLANO_SAUDE_EXAME",
            "description": "Repasse de Raio-X — Amil",
            "counterparty": "Amil",
            "amount_cents": 45000,
            "due_date": (today - timedelta(days=2)).isoformat(),
            "payment_method": "CONVENIO",
        },
    )
    assert rec1.status_code == 201
    rec1_id = rec1.json()["id"]
    assert rec1.json()["is_overdue"] is True

    # Secretária NÃO pode criar nem listar Contas a Pagar -> 403
    sec_payable = await client.post(
        "/api/v1/financial/entries",
        headers=auth_headers(sec_token, clinic_id),
        json={
            "type": "PAGAR",
            "category": "MATERIAL_EXPEDIENTE",
            "description": "Papelaria",
            "amount_cents": 12000,
            "due_date": today.isoformat(),
        },
    )
    assert sec_payable.status_code == 403

    sec_list_payable = await client.get(
        "/api/v1/financial/entries",
        params={"type": "PAGAR"},
        headers=auth_headers(sec_token, clinic_id),
    )
    assert sec_list_payable.status_code == 403

    # Categoria incoerente com o tipo (ex.: PATRIMONIO em RECEBER) -> 422
    wrong_cat = await client.post(
        "/api/v1/financial/entries",
        headers=gestor_headers,
        json={
            "type": "RECEBER",
            "category": "PATRIMONIO",
            "description": "Erro categoria",
            "amount_cents": 10000,
            "due_date": today.isoformat(),
        },
    )
    assert wrong_cat.status_code == 422

    # Gestor cria Conta a Pagar (compra de materiais para procedimentos + patrimônio)
    pay1 = await client.post(
        "/api/v1/financial/entries",
        headers=gestor_headers,
        json={
            "type": "PAGAR",
            "category": "MATERIAL_PROCEDIMENTO",
            "description": "Seringas e luvas descartáveis",
            "counterparty": "MedSupply",
            "amount_cents": 20000,
            "due_date": (today + timedelta(days=5)).isoformat(),
        },
    )
    assert pay1.status_code == 201
    pay1_id = pay1.json()["id"]

    # Dar baixa no recebimento
    settled = await client.post(
        f"/api/v1/financial/entries/{rec1_id}/settle",
        headers=auth_headers(sec_token, clinic_id),
        json={"payment_method": "TRANSFERENCIA"},
    )
    assert settled.status_code == 200
    assert settled.json()["status"] == "QUITADO"
    assert settled.json()["settled_at"] is not None

    # Resumo financeiro confere valores em centavos (BRL)
    summary = (
        await client.get("/api/v1/financial/summary", headers=gestor_headers)
    ).json()
    assert summary["receivable_settled_cents"] == 45000
    assert summary["payable_pending_cents"] == 20000
    assert summary["balance_realized_cents"] == 45000
    assert summary["balance_projected_cents"] == 25000

    # RN-03: cancelamento exige motivo e preserva registro no banco (sem exclusão física)
    cancelled = await client.post(
        f"/api/v1/financial/entries/{pay1_id}/cancel",
        headers=gestor_headers,
        json={"cancel_reason": "Pedido cancelado junto ao fornecedor"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELADO"
    assert len(fake_db.financialentry.rows) == 2

    # Auditoria registrou operações financeiras (RN-01)
    logs = (
        await client.get(
            "/api/v1/audit-logs",
            params={"entity_type": "FINANCIAL"},
            headers=gestor_headers,
        )
    ).json()
    assert len(logs) >= 4

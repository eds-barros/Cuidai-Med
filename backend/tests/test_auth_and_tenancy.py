"""Testes do Módulo 1: Autenticação JWT + Refresh, Multi-clínica (RN-00), Perfis (RN-10..13) e Auditoria (RN-01, RN-02, RN-03)."""

from __future__ import annotations

import pytest

from tests.conftest import auth_headers


@pytest.mark.asyncio
async def test_auth_register_login_refresh_and_logout(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Grupo Alfa",
            "clinic_name": "Clínica Alfa",
            "clinic_phone": "(11) 3000-1000",
            "user_name": "Carlos Gestor",
            "email": "carlos@alfa.com.br",
            "password": "SenhaForte@123",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["access_token"]
    assert data["refresh_token"]
    assert len(data["user"]["clinics"]) == 1
    assert data["user"]["clinics"][0]["role"] == "GESTOR"

    # Login
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": "carlos@alfa.com.br", "password": "SenhaForte@123"},
    )
    assert login.status_code == 200
    old_refresh = login.json()["refresh_token"]

    # Refresh rotation
    refreshed = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )
    assert refreshed.status_code == 200
    new_refresh = refreshed.json()["refresh_token"]
    assert new_refresh != old_refresh

    # Old refresh token cannot be reused
    reuse = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )
    assert reuse.status_code == 401

    # Logout revokes new refresh token
    logout = await client.post("/api/v1/auth/logout", json={"refresh_token": new_refresh})
    assert logout.status_code == 204
    after_logout = await client.post("/api/v1/auth/refresh", json={"refresh_token": new_refresh})
    assert after_logout.status_code == 401


@pytest.mark.asyncio
async def test_rn00_strict_multi_clinic_isolation(client):
    # Conta A / Clínica A
    reg_a = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Conta A",
            "clinic_name": "Clínica A",
            "user_name": "Gestor A",
            "email": "gestor@clinicaa.com.br",
            "password": "SenhaForte@123",
        },
    )
    token_a = reg_a.json()["access_token"]
    clinic_a = reg_a.json()["user"]["clinics"][0]["clinic_id"]

    # Conta B / Clínica B
    reg_b = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Conta B",
            "clinic_name": "Clínica B",
            "user_name": "Gestor B",
            "email": "gestor@clinicab.com.br",
            "password": "SenhaForte@123",
        },
    )
    token_b = reg_b.json()["access_token"]
    clinic_b = reg_b.json()["user"]["clinics"][0]["clinic_id"]

    # Cria paciente na Clínica A
    p_a = await client.post(
        "/api/v1/patients",
        headers=auth_headers(token_a, clinic_a),
        json={
            "name": "Paciente Exclusivo A",
            "cpf": "52998224725",
            "phone": "(11) 99999-1111",
        },
    )
    assert p_a.status_code == 201
    patient_a_id = p_a.json()["id"]

    # Gestor B tentando forjar X-Clinic-Id da Clínica A -> 403
    forged = await client.get(
        "/api/v1/patients",
        headers=auth_headers(token_b, clinic_a),
    )
    assert forged.status_code == 403

    # Gestor B tentando consultar paciente da Clínica A usando sua própria Clínica B -> 404
    cross_get = await client.get(
        f"/api/v1/patients/{patient_a_id}",
        headers=auth_headers(token_b, clinic_b),
    )
    assert cross_get.status_code == 404

    # Lista de pacientes da Clínica B não contém paciente da Clínica A
    list_b = await client.get("/api/v1/patients", headers=auth_headers(token_b, clinic_b))
    assert list_b.status_code == 200
    assert list_b.json() == []


@pytest.mark.asyncio
async def test_rn10_multi_clinic_per_account_and_rn03_deactivation(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Rede Saúde",
            "clinic_name": "Unidade Centro",
            "user_name": "Ana Gestora",
            "email": "ana@redesaude.com.br",
            "password": "SenhaForte@123",
        },
    )
    token = reg.json()["access_token"]
    clinic_1 = reg.json()["user"]["clinics"][0]["clinic_id"]

    # Não pode inativar a única clínica ativa
    fail_deact = await client.post(
        "/api/v1/clinics/current/deactivate",
        headers=auth_headers(token, clinic_1),
    )
    assert fail_deact.status_code == 422

    # Cria segunda clínica na mesma conta (RN-10)
    c2 = await client.post(
        "/api/v1/clinics",
        headers=auth_headers(token, clinic_1),
        json={"name": "Unidade Sul", "phone": "(11) 3333-4444"},
    )
    assert c2.status_code == 201
    clinic_2 = c2.json()["id"]

    # Usuário com 2 clínicas precisa enviar X-Clinic-Id
    missing_header = await client.get("/api/v1/clinics/current", headers=auth_headers(token))
    assert missing_header.status_code == 400

    # Inativa segunda clínica (RN-03: soft-delete)
    deact = await client.post(
        "/api/v1/clinics/current/deactivate",
        headers=auth_headers(token, clinic_2),
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False
    assert deact.json()["deactivated_at"] is not None

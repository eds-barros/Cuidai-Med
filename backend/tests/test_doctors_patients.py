"""Testes dos Módulos 2 e 3: Médicos (RN-20..23) e Pacientes (RN-30..32, RN-02)."""

from __future__ import annotations

import pytest

from tests.conftest import auth_headers


@pytest.mark.asyncio
async def test_doctors_crm_uf_uniqueness_multi_clinic_and_inactivation(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Rede Médica",
            "clinic_name": "Unidade 1",
            "user_name": "Gestora",
            "email": "gestora@rede.com.br",
            "password": "SenhaForte@123",
        },
    )
    token = reg.json()["access_token"]
    clinic_1 = reg.json()["user"]["clinics"][0]["clinic_id"]

    c2 = await client.post(
        "/api/v1/clinics",
        headers=auth_headers(token, clinic_1),
        json={"name": "Unidade 2"},
    )
    clinic_2 = c2.json()["id"]

    # Cadastra médico na Unidade 1 (RN-20)
    doc_resp = await client.post(
        "/api/v1/doctors",
        headers=auth_headers(token, clinic_1),
        json={
            "name": "Dr. Henrique Lima",
            "crm": "123456",
            "crm_uf": "SP",
            "specialty": "Ortopedia",
            "email": "henrique@rede.com.br",
            "phone": "(11) 98888-7777",
            "password": "SenhaForte@123",
        },
    )
    assert doc_resp.status_code == 201
    doctor_id = doc_resp.json()["id"]

    # RN-21: CRM + UF duplicado bloqueado mesmo em outra conta/clínica
    dup_crm = await client.post(
        "/api/v1/doctors",
        headers=auth_headers(token, clinic_2),
        json={
            "name": "Outro Médico",
            "crm": "123456",
            "crm_uf": "SP",
            "specialty": "Clínica Geral",
            "email": "outro@rede.com.br",
        },
    )
    assert dup_crm.status_code == 409

    # Mesmo número de CRM em UF diferente é permitido (par CRM + UF)
    diff_uf = await client.post(
        "/api/v1/doctors",
        headers=auth_headers(token, clinic_1),
        json={
            "name": "Dra. Paula RJ",
            "crm": "123456",
            "crm_uf": "RJ",
            "specialty": "Dermatologia",
            "email": "paula@rede.com.br",
        },
    )
    assert diff_uf.status_code == 201

    # RN-22: vincula mesmo médico à Unidade 2 com horário próprio
    linked = await client.post(
        f"/api/v1/doctors/{doctor_id}/link",
        headers=auth_headers(token, clinic_2),
        json={
            "schedule": {
                "default_slot_minutes": 45,
                "working_days": [1, 3, 5],
                "work_start_time": "09:00",
                "work_end_time": "16:00",
            }
        },
    )
    assert linked.status_code == 200
    assert linked.json()["default_slot_minutes"] == 45

    # RN-23: DELETE inativa o vínculo, nunca exclui fisicamente
    deact = await client.delete(
        f"/api/v1/doctors/{doctor_id}",
        headers=auth_headers(token, clinic_1),
    )
    assert deact.status_code == 200
    assert deact.json()["clinic_link_active"] is False
    # Continua ativo na Unidade 2!
    list_c2 = await client.get("/api/v1/doctors", headers=auth_headers(token, clinic_2))
    assert any(d["id"] == doctor_id for d in list_c2.json())


@pytest.mark.asyncio
async def test_patients_cpf_validation_encryption_duplicate_block_and_inactivation(client, fake_db):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica Vida",
            "clinic_name": "Clínica Vida",
            "user_name": "Gestor Vida",
            "email": "gestor@vida.com.br",
            "password": "SenhaForte@123",
        },
    )
    token = reg.json()["access_token"]
    clinic_id = reg.json()["user"]["clinics"][0]["clinic_id"]

    # CPF inválido rejeitado
    invalid_cpf = await client.post(
        "/api/v1/patients",
        headers=auth_headers(token, clinic_id),
        json={"name": "Teste Inválido", "cpf": "111.111.111-11", "phone": "(11) 99999-0000"},
    )
    assert invalid_cpf.status_code == 422

    # Cadastro válido (RN-30)
    created = await client.post(
        "/api/v1/patients",
        headers=auth_headers(token, clinic_id),
        json={
            "name": "Beatriz Souza",
            "cpf": "529.982.247-25",
            "birth_date": "1992-08-20",
            "phone": "(11) 98765-1234",
            "email": "beatriz@exemplo.com.br",
        },
    )
    assert created.status_code == 201
    patient_id = created.json()["id"]
    assert created.json()["cpf"] == "529.982.247-25"

    # RN-02: CPF está criptografado em repouso no banco (não aparece em texto puro)
    stored = fake_db.patient.rows[0]
    assert stored["cpfEncrypted"].startswith("v1:")
    assert "52998224725" not in stored["cpfEncrypted"]

    # RN-31: checagem preventiva de duplicidade retorna cadastro existente
    check = await client.get(
        "/api/v1/patients/check-duplicate",
        params={"cpf": "52998224725"},
        headers=auth_headers(token, clinic_id),
    )
    assert check.status_code == 200
    assert check.json()["duplicate"] is True
    assert check.json()["existing_patient"]["id"] == patient_id

    # RN-31: tentativa de salvar duplicado é bloqueada (409) e devolve cadastro existente
    dup = await client.post(
        "/api/v1/patients",
        headers=auth_headers(token, clinic_id),
        json={"name": "Beatriz Duplicada", "cpf": "52998224725", "phone": "(11) 90000-0000"},
    )
    assert dup.status_code == 409
    assert dup.json()["detail"]["existing_patient"]["id"] == patient_id

    # RN-32: exclusão inativa o paciente e preserva no banco
    deact = await client.delete(
        f"/api/v1/patients/{patient_id}",
        headers=auth_headers(token, clinic_id),
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False
    assert len(fake_db.patient.rows) == 1


@pytest.mark.asyncio
async def test_specialties_defaults_crud_duplicate_block_and_inactivation(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica Especialidades",
            "clinic_name": "Clínica Especialidades",
            "user_name": "Gestor",
            "email": "gestor@espec.com.br",
            "password": "SenhaForte@123",
        },
    )
    token = reg.json()["access_token"]
    clinic_id = reg.json()["user"]["clinics"][0]["clinic_id"]
    headers = auth_headers(token, clinic_id)

    # Especialidades padrão já vêm pré-cadastradas na criação da clínica
    initial = await client.get("/api/v1/specialties", headers=headers)
    assert initial.status_code == 200
    names = {s["name"] for s in initial.json()}
    assert {"Cardiologia", "Clínica Médica", "Pediatria", "Dermatologia"}.issubset(names)

    # Cadastra nova especialidade
    created = await client.post(
        "/api/v1/specialties",
        headers=headers,
        json={"name": "Nutrologia"},
    )
    assert created.status_code == 201
    spec_id = created.json()["id"]
    assert created.json()["name"] == "Nutrologia"

    # Bloqueia duplicidade insensível a maiúsculas/acentos
    dup = await client.post(
        "/api/v1/specialties",
        headers=headers,
        json={"name": "  nutrologia  "},
    )
    assert dup.status_code == 409

    # Secretária não pode cadastrar especialidade (RBAC)
    await client.post(
        "/api/v1/clinics/current/members",
        headers=headers,
        json={
            "name": "Recepção",
            "email": "sec@espec.com.br",
            "password": "SenhaForte@123",
            "role": "SECRETARIA",
        },
    )
    sec_tok = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "sec@espec.com.br", "password": "SenhaForte@123"},
        )
    ).json()["access_token"]
    forbidden = await client.post(
        "/api/v1/specialties",
        headers=auth_headers(sec_tok, clinic_id),
        json={"name": "Alergologia"},
    )
    assert forbidden.status_code == 403

    # Inativação (RN-03: sem exclusão física)
    deact = await client.delete(f"/api/v1/specialties/{spec_id}", headers=headers)
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    # Reativação via PATCH
    react = await client.patch(
        f"/api/v1/specialties/{spec_id}",
        headers=headers,
        json={"is_active": True, "name": "Nutrologia Clínica"},
    )
    assert react.status_code == 200
    assert react.json()["is_active"] is True
    assert react.json()["name"] == "Nutrologia Clínica"


@pytest.mark.asyncio
async def test_patient_age_and_multiple_addresses_crud(client, fake_db):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica Endereços",
            "clinic_name": "Clínica Endereços SP",
            "user_name": "Gestor End",
            "email": "gestor@end.com.br",
            "password": "SenhaForte@123",
        },
    )
    token = reg.json()["access_token"]
    clinic_id = reg.json()["user"]["clinics"][0]["clinic_id"]
    headers = auth_headers(token, clinic_id)

    # Cria paciente com data de nascimento e 2 endereços (Residencial + Trabalho)
    create_resp = await client.post(
        "/api/v1/patients",
        headers=headers,
        json={
            "name": "Fernanda Lopes",
            "cpf": "52998224725",
            "birth_date": "1990-01-15",
            "phone": "(11) 98888-1111",
            "addresses": [
                {
                    "address_type": "RESIDENCIAL",
                    "label": "Casa",
                    "zip_code": "01415001",
                    "street": "Rua Bela Cintra",
                    "number": "1420",
                    "complement": "Apto 82",
                    "neighborhood": "Consolação",
                    "city": "São Paulo",
                    "state": "sp",
                    "is_primary": True,
                },
                {
                    "address_type": "TRABALHO",
                    "label": "Escritório",
                    "zip_code": "01310-100",
                    "street": "Av. Paulista",
                    "number": "1374",
                    "neighborhood": "Bela Vista",
                    "city": "São Paulo",
                    "state": "SP",
                    "is_primary": False,
                },
            ],
        },
    )
    assert create_resp.status_code == 201
    pat = create_resp.json()
    assert pat["age_years"] is not None and pat["age_years"] >= 35
    assert len(pat["addresses"]) == 2
    assert pat["addresses"][0]["is_primary"] is True
    assert pat["addresses"][0]["zip_code"] == "01415-001"
    assert pat["addresses"][0]["state"] == "SP"
    assert pat["addresses"][1]["address_type"] == "TRABALHO"

    # Adiciona 3º endereço (Correspondência) via sub-endpoint marcando como principal
    add_addr = await client.post(
        f"/api/v1/patients/{pat['id']}/addresses",
        headers=headers,
        json={
            "address_type": "CORRESPONDENCIA",
            "street": "Rua Vergueiro",
            "number": "500",
            "city": "São Paulo",
            "state": "SP",
            "is_primary": True,
        },
    )
    assert add_addr.status_code == 201
    addrs = add_addr.json()["addresses"]
    assert len(addrs) == 3
    primary = [a for a in addrs if a["is_primary"]]
    assert len(primary) == 1
    assert primary[0]["address_type"] == "CORRESPONDENCIA"

    # Remove o endereço principal -> outro endereço vira principal automaticamente
    del_addr = await client.delete(
        f"/api/v1/patients/{pat['id']}/addresses/{primary[0]['id']}",
        headers=headers,
    )
    assert del_addr.status_code == 200
    remaining = del_addr.json()["addresses"]
    assert len(remaining) == 2
    assert sum(1 for a in remaining if a["is_primary"]) == 1



"""Testes do Módulo 4 e Lembretes: Agenda (RN-40 a RN-46)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from tests.conftest import auth_headers


def _next_weekday_brt(days_offset: int, hour: int = 10, minute: int = 0) -> datetime:
    brt = timezone(timedelta(hours=-3))
    dt = (datetime.now(brt) + timedelta(days=days_offset)).replace(
        hour=hour, minute=minute, second=0, microsecond=0
    )
    step = 1 if days_offset >= 0 else -1
    while dt.weekday() >= 5:
        dt += timedelta(days=step)
    return dt.astimezone(timezone.utc)


async def _setup_clinic_doctor_patient(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "account_name": "Clínica Agenda",
            "clinic_name": "Clínica Agenda",
            "user_name": "Gestor Agenda",
            "email": "gestor@agenda.com.br",
            "password": "SenhaForte@123",
        },
    )
    token = reg.json()["access_token"]
    clinic_id = reg.json()["user"]["clinics"][0]["clinic_id"]

    doc = await client.post(
        "/api/v1/doctors",
        headers=auth_headers(token, clinic_id),
        json={
            "name": "Dr. Lucas Prado",
            "crm": "98765",
            "crm_uf": "MG",
            "specialty": "Clínica Médica",
            "email": "lucas@agenda.com.br",
            "password": "SenhaForte@123",
            "schedule": {
                "default_slot_minutes": 30,
                "working_days": [1, 2, 3, 4, 5],
                "work_start_time": "08:00",
                "work_end_time": "18:00",
            },
        },
    )
    doctor_id = doc.json()["id"]

    p1 = await client.post(
        "/api/v1/patients",
        headers=auth_headers(token, clinic_id),
        json={"name": "Paciente Um", "cpf": "52998224725", "phone": "(31) 99999-1111"},
    )
    p2 = await client.post(
        "/api/v1/patients",
        headers=auth_headers(token, clinic_id),
        json={"name": "Paciente Dois", "cpf": "11144477735", "phone": "(31) 99999-2222"},
    )
    return token, clinic_id, doctor_id, p1.json()["id"], p2.json()["id"]


@pytest.mark.asyncio
async def test_rn40_overlap_rn42_cancel_reason_rn43_noshow_rn46_confirm_and_reminder(client):
    token, clinic_id, doctor_id, p1_id, p2_id = await _setup_clinic_doctor_patient(client)
    headers = auth_headers(token, clinic_id)

    future_start = _next_weekday_brt(3, hour=10, minute=0)

    # RN-45: duração padrão de 30 min aplicada automaticamente
    a1 = await client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "doctor_id": doctor_id,
            "patient_id": p1_id,
            "start_time": future_start.isoformat(),
        },
    )
    assert a1.status_code == 201
    appt1 = a1.json()
    assert appt1["status"] == "AGENDADA"
    assert appt1["reminder_channel"] == "WHATSAPP"
    assert appt1["reminder_status"] == "PENDENTE"

    # RN-40: sobreposição parcial (10:15..10:45) bloqueada com 409
    overlap = await client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "doctor_id": doctor_id,
            "patient_id": p2_id,
            "start_time": (future_start + timedelta(minutes=15)).isoformat(),
        },
    )
    assert overlap.status_code == 409

    # RN-45: fora da janela de atendimento (19:00) bloqueado com 422
    after_hours = _next_weekday_brt(3, hour=19, minute=0)
    out_hours = await client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "doctor_id": doctor_id,
            "patient_id": p2_id,
            "start_time": after_hours.isoformat(),
        },
    )
    assert out_hours.status_code == 422

    # RN-43: marcar FALTOU para consulta futura -> 422
    future_noshow = await client.patch(
        f"/api/v1/appointments/{appt1['id']}/status",
        headers=headers,
        json={"status": "FALTOU"},
    )
    assert future_noshow.status_code == 422

    # RN-46: confirmação manual antes do canal de envio
    confirmed = await client.post(
        f"/api/v1/appointments/{appt1['id']}/confirm",
        headers=headers,
        json={"confirmation_note": "Confirmado via ligação telefônica"},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "CONFIRMADA"
    assert confirmed.json()["confirmed_at"] is not None

    # RN-46: disparo do lembrete via adaptador isolado
    rem = await client.post(
        f"/api/v1/appointments/{appt1['id']}/send-reminder",
        headers=headers,
        json={"channel": "WHATSAPP"},
    )
    assert rem.status_code == 200
    assert rem.json()["sent"] is True
    assert rem.json()["channel"] == "WHATSAPP"

    # RN-42: cancelar exige motivo e preserva registro na agenda
    bad_cancel = await client.patch(
        f"/api/v1/appointments/{appt1['id']}/status",
        headers=headers,
        json={"status": "CANCELADA"},
    )
    assert bad_cancel.status_code == 422

    cancelled = await client.post(
        f"/api/v1/appointments/{appt1['id']}/cancel",
        headers=headers,
        json={"cancel_reason": "Paciente solicitou remarcação por imprevisto"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELADA"
    assert "imprevisto" in cancelled.json()["cancel_reason"]

    # Após cancelar, o mesmo horário fica livre para outro paciente (RN-40)
    rebooked = await client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "doctor_id": doctor_id,
            "patient_id": p2_id,
            "start_time": future_start.isoformat(),
        },
    )
    assert rebooked.status_code == 201

    # RN-43: marcar FALTOU em consulta cuja data/hora já passou -> permitido
    past_start = _next_weekday_brt(-3, hour=11, minute=0)
    past_appt = await client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "doctor_id": doctor_id,
            "patient_id": p1_id,
            "start_time": past_start.isoformat(),
        },
    )
    assert past_appt.status_code == 201
    noshow_ok = await client.patch(
        f"/api/v1/appointments/{past_appt.json()['id']}/status",
        headers=headers,
        json={"status": "FALTOU"},
    )
    assert noshow_ok.status_code == 200
    assert noshow_ok.json()["status"] == "FALTOU"

    # RN-44: visualização por dia e semana filtrada por médico
    brt = timezone(timedelta(hours=-3))
    target_day = future_start.astimezone(brt).date().isoformat()
    day_view = await client.get(
        "/api/v1/appointments",
        params={"view": "day", "date": target_day, "doctor_id": doctor_id},
        headers=headers,
    )
    assert day_view.status_code == 200
    # Inclui a cancelada (preservada por RN-42) e a nova agendada
    assert len(day_view.json()) == 2


@pytest.mark.asyncio
async def test_procedures_catalog_and_unified_exam_scheduling(client):
    token, clinic_id, doctor_id, p1_id, p2_id = await _setup_clinic_doctor_patient(client)
    headers = auth_headers(token, clinic_id)

    # Procedimentos padrão já vêm pré-cadastrados (Exame de Sangue, Raio-X, Tomografia...)
    procs_resp = await client.get("/api/v1/procedures", headers=headers)
    assert procs_resp.status_code == 200
    proc_names = {p["name"] for p in procs_resp.json()}
    assert "Raio-X" in proc_names
    assert "Tomografia Computadorizada" in proc_names

    # Cadastra novo procedimento customizado
    custom = await client.post(
        "/api/v1/procedures",
        headers=headers,
        json={
            "name": "Densitometria Óssea",
            "category": "EXAME_IMAGEM",
            "default_duration_minutes": 25,
            "preparation_notes": "Evitar suplementos de cálcio 24h antes.",
        },
    )
    assert custom.status_code == 201
    proc_id = custom.json()["id"]

    # Duplicidade bloqueada
    dup = await client.post(
        "/api/v1/procedures",
        headers=headers,
        json={"name": "densitometria ossea", "category": "EXAME_IMAGEM"},
    )
    assert dup.status_code == 409

    # Agenda procedimento/exame SEM médico específico na mesma agenda
    exam_start = _next_weekday_brt(4, hour=10, minute=0)
    exam_appt = await client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "type": "PROCEDIMENTO",
            "procedure_id": proc_id,
            "patient_id": p1_id,
            "start_time": exam_start.isoformat(),
            "notes": "Pedido médico anexo na recepção",
        },
    )
    assert exam_appt.status_code == 201
    body = exam_appt.json()
    assert body["type"] == "PROCEDIMENTO"
    assert body["procedure_name"] == "Densitometria Óssea"
    assert body["doctor_id"] is None

    # Bloqueia sobreposição de horário para o mesmo paciente
    overlap_patient = await client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "type": "PROCEDIMENTO",
            "procedure_id": proc_id,
            "patient_id": p1_id,
            "start_time": (exam_start + timedelta(minutes=10)).isoformat(),
        },
    )
    assert overlap_patient.status_code == 409

    # Lembrete para exame funciona com texto adequado
    rem = await client.post(
        f"/api/v1/appointments/{body['id']}/send-reminder",
        headers=headers,
        json={},
    )
    assert rem.status_code == 200
    assert "Densitometria Óssea" in rem.json()["message_preview"]

    # Filtro por type=PROCEDIMENTO na mesma agenda
    brt = timezone(timedelta(hours=-3))
    target_day = exam_start.astimezone(brt).date().isoformat()
    filtered = await client.get(
        "/api/v1/appointments",
        params={"view": "day", "date": target_day, "type": "PROCEDIMENTO"},
        headers=headers,
    )
    assert filtered.status_code == 200
    assert len(filtered.json()) == 1
    assert filtered.json()[0]["procedure_id"] == proc_id

    # Inativação lógica do procedimento (RN-03)
    deact = await client.delete(f"/api/v1/procedures/{proc_id}", headers=headers)
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False


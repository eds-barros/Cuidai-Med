"""Adaptador local/simulado de envio de lembretes para desenvolvimento e testes (RN-46)."""

from __future__ import annotations

import logging
import uuid
from datetime import timedelta, timezone

from app.services.reminder.base import ReminderProvider, ReminderRequest, ReminderResult

logger = logging.getLogger("cuidaimed.reminder")


class MockReminderProvider(ReminderProvider):
    """Simula envio de lembrete (WhatsApp, E-mail ou SMS) registrando em log."""

    async def send_reminder(self, request: ReminderRequest) -> ReminderResult:
        brt = timezone(timedelta(hours=-3))
        local_dt = request.start_time.astimezone(brt)
        formatted_dt = local_dt.strftime("%d/%m/%Y às %H:%M")
        target_text = (
            f"seu {request.doctor_name}"
            if request.doctor_name.startswith("procedimento/exame")
            else f"sua consulta com {request.doctor_name}"
        )
        preview = (
            f"[{request.clinic_name}] Olá, {request.patient_name}! "
            f"Lembrete de {target_text} em {formatted_dt}. "
            f"Por favor, confirme sua presença."
        )
        external_id = f"mock-rem-{uuid.uuid4().hex[:12]}"
        logger.info(
            "Lembrete simulado (%s) enviado para %s (%s): %s",
            request.channel,
            request.patient_name,
            request.patient_phone if request.channel != "EMAIL" else request.patient_email,
            preview,
        )
        return ReminderResult(
            sent=True,
            provider="mock_reminder",
            channel=request.channel,
            external_id=external_id,
            message_preview=preview,
        )

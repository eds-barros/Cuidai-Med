"""Camada isolada de envio de lembretes de consulta (RN-46)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class ReminderRequest:
    appointment_id: str
    clinic_name: str
    patient_name: str
    patient_phone: str
    patient_email: str | None
    doctor_name: str
    start_time: datetime
    channel: str  # WHATSAPP | EMAIL | SMS


@dataclass(frozen=True)
class ReminderResult:
    sent: bool
    provider: str
    channel: str
    external_id: str
    message_preview: str


class ReminderProvider(ABC):
    """Interface isolada para troca de provedor de WhatsApp/E-mail/SMS sem afetar o domínio."""

    @abstractmethod
    async def send_reminder(self, request: ReminderRequest) -> ReminderResult:
        raise NotImplementedError

from __future__ import annotations

from app.core.config import get_settings
from app.services.reminder.base import ReminderProvider
from app.services.reminder.mock_provider import MockReminderProvider


def get_reminder_provider() -> ReminderProvider:
    provider_name = get_settings().reminder_provider.strip().lower()
    if provider_name == "mock_reminder":
        return MockReminderProvider()
    raise ValueError(f"Provedor de lembretes não suportado: '{provider_name}'.")

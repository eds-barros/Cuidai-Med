"""Validadores de padrões brasileiros (CPF, UF, CRM, horário HH:MM, telefone)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import re

VALID_UFS: frozenset[str] = frozenset(
    {
        "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO",
        "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI",
        "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
    }
)

_HHMM_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def normalize_cpf(value: str) -> str:
    return "".join(ch for ch in value if ch.isdigit())


def validate_cpf(value: str) -> str:
    """Valida CPF brasileiro (11 dígitos + dígitos verificadores) e retorna somente dígitos."""
    digits = normalize_cpf(value)
    if len(digits) != 11 or digits == digits[0] * 11:
        raise ValueError("CPF inválido.")

    total_1 = sum(int(digits[i]) * (10 - i) for i in range(9))
    rem_1 = (total_1 * 10) % 11
    digit_1 = 0 if rem_1 == 10 else rem_1
    if digit_1 != int(digits[9]):
        raise ValueError("CPF inválido.")

    total_2 = sum(int(digits[i]) * (11 - i) for i in range(10))
    rem_2 = (total_2 * 10) % 11
    digit_2 = 0 if rem_2 == 10 else rem_2
    if digit_2 != int(digits[10]):
        raise ValueError("CPF inválido.")

    return digits


def validate_uf(value: str) -> str:
    uf = value.strip().upper()
    if uf not in VALID_UFS:
        raise ValueError(f"UF inválida: '{value}'. Informe uma UF brasileira válida (ex.: SP, RJ, MG).")
    return uf


def validate_crm(value: str) -> str:
    crm = re.sub(r"[^0-9A-Za-z]", "", value.strip()).upper()
    if len(crm) < 3 or len(crm) > 20:
        raise ValueError("CRM deve conter entre 3 e 20 caracteres alfanuméricos.")
    return crm


def validate_hhmm(value: str) -> str:
    v = value.strip()
    if not _HHMM_RE.match(v):
        raise ValueError("Horário inválido. Utilize o formato HH:MM (ex.: 08:00).")
    return v


def normalize_phone(value: str) -> str:
    cleaned = value.strip()
    digits = "".join(ch for ch in cleaned if ch.isdigit())
    if len(digits) < 10 or len(digits) > 13:
        raise ValueError("Telefone inválido. Informe DDD e número (ex.: (11) 99999-8888).")
    return cleaned


def normalize_cep(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    digits = "".join(ch for ch in cleaned if ch.isdigit())
    if len(digits) != 8:
        raise ValueError("CEP inválido. Informe 8 dígitos (ex.: 01415-000).")
    return f"{digits[:5]}-{digits[5:]}"


def compute_age_years(
    birth_date: date | datetime | None,
    reference_date: date | None = None,
) -> int | None:
    """Calcula a idade em anos completos a partir da data de nascimento (horário de Brasília)."""
    if birth_date is None:
        return None
    b_date = birth_date.date() if isinstance(birth_date, datetime) else birth_date
    ref = reference_date or datetime.now(timezone(timedelta(hours=-3))).date()
    years = ref.year - b_date.year - ((ref.month, ref.day) < (b_date.month, b_date.day))
    return years if years >= 0 else None

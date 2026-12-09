"""Especialidades médicas padrão pré-cadastradas por clínica."""

from __future__ import annotations

import unicodedata
from typing import Any

DEFAULT_SPECIALTIES: tuple[str, ...] = (
    "Cardiologia",
    "Clínica Médica",
    "Dermatologia",
    "Endocrinologia",
    "Gastroenterologia",
    "Geriatria",
    "Ginecologia e Obstetrícia",
    "Neurologia",
    "Oftalmologia",
    "Ortopedia e Traumatologia",
    "Otorrinolaringologia",
    "Pediatria",
    "Pneumologia",
    "Psiquiatria",
    "Reumatologia",
    "Urologia",
)


def normalize_specialty_name(name: str) -> str:
    cleaned = " ".join(name.strip().split())
    nfkd = unicodedata.normalize("NFKD", cleaned)
    ascii_only = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return ascii_only.lower()


async def seed_default_specialties_for_clinic(db: Any, clinic_id: str) -> None:
    """Garante de forma idempotente que todas as especialidades padrão existam na clínica."""
    existing = await db.specialty.find_many(where={"clinicId": clinic_id})
    existing_norms = {item.nameNormalized for item in existing}

    for spec_name in DEFAULT_SPECIALTIES:
        norm = normalize_specialty_name(spec_name)
        if norm not in existing_norms:
            await db.specialty.create(
                data={
                    "clinicId": clinic_id,
                    "name": spec_name,
                    "nameNormalized": norm,
                }
            )
            existing_norms.add(norm)

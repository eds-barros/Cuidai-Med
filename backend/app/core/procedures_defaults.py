"""Procedimentos e exames padrão pré-cadastrados por clínica."""

from __future__ import annotations

import unicodedata
from typing import Any

DEFAULT_PROCEDURES: tuple[dict[str, Any], ...] = (
    {
        "name": "Exame de Sangue (Hemograma Completo)",
        "category": "EXAME_LABORATORIAL",
        "default_duration_minutes": 15,
        "preparation_notes": "Jejum de 8 horas (ingestão de água permitida).",
    },
    {
        "name": "Glicemia em Jejum",
        "category": "EXAME_LABORATORIAL",
        "default_duration_minutes": 15,
        "preparation_notes": "Jejum obrigatório de 8 a 12 horas.",
    },
    {
        "name": "Exame de Urina (EAS)",
        "category": "EXAME_LABORATORIAL",
        "default_duration_minutes": 15,
        "preparation_notes": "Coletar preferencialmente a primeira urina da manhã em frasco estéril.",
    },
    {
        "name": "Raio-X",
        "category": "EXAME_IMAGEM",
        "default_duration_minutes": 20,
        "preparation_notes": "Retirar objetos metálicos da região a ser examinada.",
    },
    {
        "name": "Tomografia Computadorizada",
        "category": "EXAME_IMAGEM",
        "default_duration_minutes": 40,
        "preparation_notes": "Jejum de 4 horas quando houver uso de contraste; levar exames anteriores.",
    },
    {
        "name": "Ressonância Magnética",
        "category": "EXAME_IMAGEM",
        "default_duration_minutes": 45,
        "preparation_notes": "Informar previamente presença de próteses metálicas, clipes ou marca-passo.",
    },
    {
        "name": "Ultrassonografia",
        "category": "EXAME_IMAGEM",
        "default_duration_minutes": 30,
        "preparation_notes": "Seguir orientação de jejum ou bexiga cheia conforme o tipo de ultrassom.",
    },
    {
        "name": "Eletrocardiograma (ECG)",
        "category": "EXAME_CARDIOLOGICO",
        "default_duration_minutes": 20,
        "preparation_notes": "Evitar cremes ou óleos na região do tórax no dia do exame.",
    },
    {
        "name": "Ecocardiograma",
        "category": "EXAME_CARDIOLOGICO",
        "default_duration_minutes": 30,
        "preparation_notes": "Não requer jejum; levar exames cardiológicos anteriores se possuir.",
    },
    {
        "name": "Espirometria",
        "category": "PROCEDIMENTO_CLINICO",
        "default_duration_minutes": 30,
        "preparation_notes": "Evitar café e broncodilatadores nas horas que antecedem, conforme orientação médica.",
    },
)


def normalize_procedure_name(name: str) -> str:
    cleaned = " ".join(name.strip().split())
    nfkd = unicodedata.normalize("NFKD", cleaned)
    ascii_only = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return ascii_only.lower()


async def seed_default_procedures_for_clinic(db: Any, clinic_id: str) -> None:
    """Garante de forma idempotente os procedimentos/exames padrão na clínica."""
    existing = await db.procedure.find_many(where={"clinicId": clinic_id})
    existing_norms = {item.nameNormalized for item in existing}

    for proc in DEFAULT_PROCEDURES:
        norm = normalize_procedure_name(proc["name"])
        if norm not in existing_norms:
            await db.procedure.create(
                data={
                    "clinicId": clinic_id,
                    "name": proc["name"],
                    "nameNormalized": norm,
                    "category": proc["category"],
                    "defaultDurationMinutes": proc["default_duration_minutes"],
                    "preparationNotes": proc["preparation_notes"],
                }
            )
            existing_norms.add(norm)

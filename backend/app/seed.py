"""Seed idempotente com dados brasileiros realistas para demonstração local."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

from app.core.crypto import blind_index_cpf, encrypt_json, encrypt_text, mask_cpf
from app.core.procedures_defaults import seed_default_procedures_for_clinic
from app.core.security import hash_password
from app.core.specialties_defaults import seed_default_specialties_for_clinic
from app.routers.prescriptions import _compute_canonical_hash, _generate_verification_code
from app.services.signature.base import SignatureRequest
from app.services.signature.factory import get_signature_provider

try:
    from prisma import Json as PrismaJson
except Exception:  # pragma: no cover
    def PrismaJson(value: Any) -> Any:  # type: ignore[misc]
        return value


async def seed_with_db(db: Any) -> None:
    existing = await db.user.find_unique(where={"email": "gestor@cuidaimed.com.br"})
    if existing:
        print("Seed já aplicado anteriormente. Nenhuma alteração necessária.")
        return

    account = await db.account.create(data={"name": "Grupo Saúde Cuidaí"})

    clinic_sp = await db.clinic.create(
        data={
            "accountId": account.id,
            "name": "Clínica Cuidaí Jardins (SP)",
            "phone": "(11) 3255-4100",
            "reminderChannel": "WHATSAPP",
            "reminderHoursBefore": 24,
        }
    )
    clinic_campinas = await db.clinic.create(
        data={
            "accountId": account.id,
            "name": "Clínica Cuidaí Cambuí (Campinas)",
            "phone": "(19) 3294-2200",
            "reminderChannel": "EMAIL",
            "reminderHoursBefore": 24,
        }
    )

    await seed_default_specialties_for_clinic(db, clinic_sp.id)
    await seed_default_specialties_for_clinic(db, clinic_campinas.id)
    await seed_default_procedures_for_clinic(db, clinic_sp.id)
    await seed_default_procedures_for_clinic(db, clinic_campinas.id)

    # Usuários dos 3 perfis mínimos (RN-11)
    gestor = await db.user.create(
        data={
            "accountId": account.id,
            "name": "Fernanda Almeida",
            "email": "gestor@cuidaimed.com.br",
            "passwordHash": hash_password("CuidaMed@2026"),
        }
    )
    medico_user = await db.user.create(
        data={
            "accountId": account.id,
            "name": "Dr. Ricardo Mendes",
            "email": "ricardo.mendes@cuidaimed.com.br",
            "passwordHash": hash_password("CuidaMed@2026"),
        }
    )
    medica_user = await db.user.create(
        data={
            "accountId": account.id,
            "name": "Dra. Camila Nogueira",
            "email": "camila.nogueira@cuidaimed.com.br",
            "passwordHash": hash_password("CuidaMed@2026"),
        }
    )
    secretaria_user = await db.user.create(
        data={
            "accountId": account.id,
            "name": "Juliana Costa",
            "email": "secretaria@cuidaimed.com.br",
            "passwordHash": hash_password("CuidaMed@2026"),
        }
    )

    for clinic_id in (clinic_sp.id, clinic_campinas.id):
        await db.clinicmembership.create(
            data={"clinicId": clinic_id, "userId": gestor.id, "role": "GESTOR"}
        )

    await db.clinicmembership.create(
        data={"clinicId": clinic_sp.id, "userId": medico_user.id, "role": "MEDICO"}
    )
    await db.clinicmembership.create(
        data={"clinicId": clinic_campinas.id, "userId": medico_user.id, "role": "MEDICO"}
    )
    await db.clinicmembership.create(
        data={"clinicId": clinic_sp.id, "userId": medica_user.id, "role": "MEDICO"}
    )
    await db.clinicmembership.create(
        data={"clinicId": clinic_sp.id, "userId": secretaria_user.id, "role": "SECRETARIA"}
    )

    # Médicos (RN-20 a RN-22)
    dr_ricardo = await db.doctor.create(
        data={
            "accountId": account.id,
            "userId": medico_user.id,
            "name": "Dr. Ricardo Mendes",
            "crm": "148920",
            "crmUf": "SP",
            "specialty": "Clínica Médica",
            "email": "ricardo.mendes@cuidaimed.com.br",
            "phone": "(11) 98123-4567",
        }
    )
    dra_camila = await db.doctor.create(
        data={
            "accountId": account.id,
            "userId": medica_user.id,
            "name": "Dra. Camila Nogueira",
            "crm": "173412",
            "crmUf": "SP",
            "specialty": "Cardiologia",
            "email": "camila.nogueira@cuidaimed.com.br",
            "phone": "(11) 98765-4321",
        }
    )
    dr_bruno = await db.doctor.create(
        data={
            "accountId": account.id,
            "userId": None,
            "name": "Dr. Bruno Ferreira",
            "crm": "189540",
            "crmUf": "SP",
            "specialty": "Pediatria",
            "email": "bruno.ferreira@cuidaimed.com.br",
            "phone": "(11) 98321-6543",
        }
    )
    dra_renata = await db.doctor.create(
        data={
            "accountId": account.id,
            "userId": None,
            "name": "Dra. Renata Oliveira",
            "crm": "162310",
            "crmUf": "SP",
            "specialty": "Dermatologia",
            "email": "renata.oliveira@cuidaimed.com.br",
            "phone": "(11) 98456-9870",
        }
    )

    # Vínculos multi-clínica (RN-22, RN-45)
    await db.clinicdoctor.create(
        data={
            "clinicId": clinic_sp.id,
            "doctorId": dr_ricardo.id,
            "defaultSlotMinutes": 30,
            "workingDays": PrismaJson([1, 2, 3, 4, 5]),
            "workStartTime": "08:00",
            "workEndTime": "18:00",
        }
    )
    await db.clinicdoctor.create(
        data={
            "clinicId": clinic_campinas.id,
            "doctorId": dr_ricardo.id,
            "defaultSlotMinutes": 40,
            "workingDays": PrismaJson([2, 4]),
            "workStartTime": "09:00",
            "workEndTime": "17:00",
        }
    )
    await db.clinicdoctor.create(
        data={
            "clinicId": clinic_sp.id,
            "doctorId": dra_camila.id,
            "defaultSlotMinutes": 30,
            "workingDays": PrismaJson([1, 2, 3, 4, 5]),
            "workStartTime": "08:00",
            "workEndTime": "17:00",
        }
    )
    await db.clinicdoctor.create(
        data={
            "clinicId": clinic_sp.id,
            "doctorId": dr_bruno.id,
            "defaultSlotMinutes": 30,
            "workingDays": PrismaJson([1, 2, 3, 4, 5]),
            "workStartTime": "08:00",
            "workEndTime": "18:00",
        }
    )
    await db.clinicdoctor.create(
        data={
            "clinicId": clinic_sp.id,
            "doctorId": dra_renata.id,
            "defaultSlotMinutes": 30,
            "workingDays": PrismaJson([1, 3, 5]),
            "workStartTime": "09:00",
            "workEndTime": "17:00",
        }
    )

    # Pacientes (RN-30, RN-31, RN-02)
    cpf_maria = "52998224725"
    patient_maria = await db.patient.create(
        data={
            "clinicId": clinic_sp.id,
            "name": "Maria Eduarda Oliveira",
            "cpfEncrypted": encrypt_text(cpf_maria),
            "cpfHash": blind_index_cpf(clinic_sp.id, cpf_maria),
            "cpfLast4": cpf_maria[-4:],
            "birthDate": datetime(1988, 5, 14, tzinfo=timezone.utc),
            "phone": "(11) 99210-3344",
            "email": "maria.oliveira@exemplo.com.br",
        }
    )

    cpf_joao = "11144477735"
    patient_joao = await db.patient.create(
        data={
            "clinicId": clinic_sp.id,
            "name": "João Pedro Santos",
            "cpfEncrypted": encrypt_text(cpf_joao),
            "cpfHash": blind_index_cpf(clinic_sp.id, cpf_joao),
            "cpfLast4": cpf_joao[-4:],
            "birthDate": datetime(1975, 11, 2, tzinfo=timezone.utc),
            "phone": "(11) 99455-7788",
            "email": "joao.santos@exemplo.com.br",
        }
    )

    # Endereços de demonstração (múltiplos endereços por paciente: residencial, trabalho etc.)
    await db.patientaddress.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_maria.id,
            "addressType": "RESIDENCIAL",
            "label": "Residencial",
            "zipCode": "01415-001",
            "street": "Rua Bela Cintra",
            "number": "1420",
            "complement": "Apto 82",
            "neighborhood": "Consolação",
            "city": "São Paulo",
            "state": "SP",
            "isPrimary": True,
        }
    )
    await db.patientaddress.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_maria.id,
            "addressType": "TRABALHO",
            "label": "Trabalho",
            "zipCode": "01310-100",
            "street": "Av. Paulista",
            "number": "1374",
            "complement": "12º andar - Conj. 1204",
            "neighborhood": "Bela Vista",
            "city": "São Paulo",
            "state": "SP",
            "isPrimary": False,
        }
    )
    await db.patientaddress.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_joao.id,
            "addressType": "RESIDENCIAL",
            "label": "Residencial",
            "zipCode": "05422-001",
            "street": "Rua dos Pinheiros",
            "number": "680",
            "complement": "Casa 2",
            "neighborhood": "Pinheiros",
            "city": "São Paulo",
            "state": "SP",
            "isPrimary": True,
        }
    )

    # Consultas (uma realizada no passado, uma confirmada hoje e uma agendada amanhã)
    brt = timezone(timedelta(hours=-3))
    now_brt = datetime.now(brt)

    past_day = (now_brt - timedelta(days=2)).replace(hour=10, minute=0, second=0, microsecond=0)
    while past_day.weekday() >= 5:
        past_day -= timedelta(days=1)

    appt_realizada = await db.appointment.create(
        data={
            "clinicId": clinic_sp.id,
            "doctorId": dr_ricardo.id,
            "patientId": patient_maria.id,
            "startTime": past_day.astimezone(timezone.utc),
            "endTime": (past_day + timedelta(minutes=30)).astimezone(timezone.utc),
            "status": "REALIZADA",
            "confirmedAt": (past_day - timedelta(days=1)).astimezone(timezone.utc),
            "confirmedById": secretaria_user.id,
            "reminderChannel": "WHATSAPP",
            "reminderStatus": "ENVIADO",
            "createdById": secretaria_user.id,
        }
    )

    today_slot = now_brt.replace(hour=16, minute=0, second=0, microsecond=0)
    while today_slot.weekday() >= 5:
        today_slot += timedelta(days=1)

    await db.appointment.create(
        data={
            "clinicId": clinic_sp.id,
            "type": "CONSULTA",
            "doctorId": dr_ricardo.id,
            "patientId": patient_maria.id,
            "startTime": today_slot.astimezone(timezone.utc),
            "endTime": (today_slot + timedelta(minutes=30)).astimezone(timezone.utc),
            "status": "AGENDADA",
            "reminderChannel": "WHATSAPP",
            "reminderScheduledFor": (today_slot - timedelta(hours=24)).astimezone(timezone.utc),
            "reminderStatus": "PENDENTE",
            "notes": "Retorno de acompanhamento",
            "createdById": secretaria_user.id,
        }
    )

    # Procedimento/exame de exemplo agendado hoje na mesma agenda
    hemograma = await db.procedure.find_first(
        where={"clinicId": clinic_sp.id, "name": "Exame de Sangue (Hemograma Completo)"}
    )
    if hemograma:
        exam_slot = now_brt.replace(hour=9, minute=30, second=0, microsecond=0)
        while exam_slot.weekday() >= 5:
            exam_slot += timedelta(days=1)
        await db.appointment.create(
            data={
                "clinicId": clinic_sp.id,
                "type": "PROCEDIMENTO",
                "doctorId": None,
                "procedureId": hemograma.id,
                "patientId": patient_joao.id,
                "startTime": exam_slot.astimezone(timezone.utc),
                "endTime": (exam_slot + timedelta(minutes=hemograma.defaultDurationMinutes)).astimezone(timezone.utc),
                "status": "CONFIRMADA",
                "confirmedAt": now_brt.astimezone(timezone.utc),
                "confirmedById": secretaria_user.id,
                "confirmationNote": "Paciente orientado sobre jejum de 8h",
                "reminderChannel": "WHATSAPP",
                "reminderScheduledFor": (exam_slot - timedelta(hours=24)).astimezone(timezone.utc),
                "reminderStatus": "PENDENTE",
                "notes": "Coleta laboratorial solicitada na consulta anterior",
                "createdById": secretaria_user.id,
            }
        )

    next_day = (now_brt + timedelta(days=1)).replace(hour=14, minute=0, second=0, microsecond=0)
    while next_day.weekday() >= 5:
        next_day += timedelta(days=1)

    await db.appointment.create(
        data={
            "clinicId": clinic_sp.id,
            "doctorId": dra_camila.id,
            "patientId": patient_joao.id,
            "startTime": next_day.astimezone(timezone.utc),
            "endTime": (next_day + timedelta(minutes=30)).astimezone(timezone.utc),
            "status": "CONFIRMADA",
            "confirmedAt": now_brt.astimezone(timezone.utc),
            "confirmedById": secretaria_user.id,
            "confirmationNote": "Confirmado por telefone na recepção",
            "reminderChannel": "WHATSAPP",
            "reminderScheduledFor": (next_day - timedelta(hours=24)).astimezone(timezone.utc),
            "reminderStatus": "PENDENTE",
            "createdById": secretaria_user.id,
        }
    )

    # Prontuário vinculado à consulta realizada (RN-60)
    rec = await db.medicalrecord.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_maria.id,
            "appointmentId": appt_realizada.id,
            "authorDoctorId": dr_ricardo.id,
            "currentVersion": 1,
        }
    )
    await db.medicalrecordversion.create(
        data={
            "medicalRecordId": rec.id,
            "versionNumber": 1,
            "authorUserId": medico_user.id,
            "contentEncrypted": encrypt_json(
                {
                    "chief_complaint": "Cefaleia tensional há 3 dias.",
                    "clinical_notes": "Paciente refere dor frontal em aperto de intensidade moderada, piora ao final do dia. Nega febre, náuseas ou alterações visuais.",
                    "physical_exam": "BEG, corada, hidratada, anictérica. Ausculta cardiopulmonar sem ruídos adventícios. Exame neurológico sumário sem déficits focais.",
                    "vital_signs": {
                        "blood_pressure": "120/80 mmHg",
                        "heart_rate_bpm": 72,
                        "respiratory_rate_rpm": 16,
                        "temperature_c": 36.5,
                        "oxygen_saturation_pct": 99,
                        "weight_kg": 64.5,
                        "height_cm": 165.0,
                        "capillary_glucose_mg_dl": 92,
                    },
                    "cid_code": "G44.2",
                    "assessment": "Cefaleia tensional primária.",
                    "plan": "Analgesia sintomática, hidratação, higiene do sono e retorno em 15 dias se persistir.",
                }
            ),
            "changeReason": "Registro inicial da consulta",
        }
    )

    # Resumo longitudinal (problemas ativos, alergias e intervenções atuais)
    await db.patienthealthsummary.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_maria.id,
            "version": 1,
            "updatedByUserId": medico_user.id,
            "summaryEncrypted": encrypt_json(
                {
                    "blood_type": "O+",
                    "problems": [
                        {
                            "name": "Cefaleia tensional recorrente",
                            "code": "G44.2",
                            "status": "ATIVO",
                            "onset_date": "2026-10-01",
                            "notes": "Associada a sobrecarga ocupacional.",
                        },
                        {
                            "name": "Rinite alérgica leve",
                            "code": "J30.4",
                            "status": "ATIVO",
                            "onset_date": "2024-03-10",
                            "notes": "Crises sazonais controladas.",
                        },
                    ],
                    "allergies": [
                        {
                            "substance": "Penicilina / Amoxicilina",
                            "reaction": "Urticária generalizada",
                            "severity": "GRAVE",
                        }
                    ],
                    "current_interventions": [
                        {
                            "name": "Fisioterapia cervical e alongamentos",
                            "type": "TERAPIA",
                            "dosage_or_frequency": "2x por semana",
                            "notes": "Prevenção de cefaleia tensional.",
                        }
                    ],
                    "clinical_background": "Sem cirurgias prévias. Histórico familiar materno de hipertensão arterial sistêmica.",
                }
            ),
        }
    )

    # Documentos clínicos (Atestado Médico + Declaração de Comparecimento), Solicitação de Exames e Encaminhamento RAS
    cpf_maria_masked = mask_cpf(cpf_maria)
    await db.clinicaldocument.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_maria.id,
            "appointmentId": appt_realizada.id,
            "authorDoctorId": dr_ricardo.id,
            "documentType": "ATESTADO_MEDICO",
            "title": "Atestado Médico",
            "contentEncrypted": encrypt_json(
                {
                    "body_text": (
                        f"Atesto que o(a) paciente {patient_maria.name}, portador(a) do CPF "
                        f"{cpf_maria_masked}, esteve sob cuidados médicos no dia "
                        f"{past_day.strftime('%d/%m/%Y')} e deverá permanecer em repouso pelo período de 2 dia(s)."
                    ),
                    "days_off": 2,
                    "cid_code": "G44.2",
                    "cid_authorized": True,
                    "doctor_specialty": dr_ricardo.specialty,
                    "clinic_name": clinic_sp.name,
                    "clinic_phone": clinic_sp.phone,
                    "verification_code": "CMAT2026X9K",
                }
            ),
            "doctorNameSnapshot": dr_ricardo.name,
            "doctorCrmSnapshot": dr_ricardo.crm,
            "doctorCrmUfSnapshot": dr_ricardo.crmUf,
            "patientNameSnapshot": patient_maria.name,
            "patientCpfMaskedSnapshot": cpf_maria_masked,
            "issuedAt": past_day.astimezone(timezone.utc),
        }
    )
    await db.clinicaldocument.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_maria.id,
            "appointmentId": appt_realizada.id,
            "authorDoctorId": dr_ricardo.id,
            "documentType": "DECLARACAO_COMPARECIMENTO",
            "title": "Declaração de Comparecimento",
            "contentEncrypted": encrypt_json(
                {
                    "body_text": "Declaro para os devidos fins que a paciente Maria Eduarda Oliveira compareceu a atendimento médico nesta unidade no período matutino.",
                    "days_off": 0,
                    "cid_code": None,
                    "cid_authorized": False,
                    "doctor_specialty": dr_ricardo.specialty,
                    "clinic_name": clinic_sp.name,
                    "clinic_phone": clinic_sp.phone,
                    "verification_code": "CMDC2026P4M",
                }
            ),
            "doctorNameSnapshot": dr_ricardo.name,
            "doctorCrmSnapshot": dr_ricardo.crm,
            "doctorCrmUfSnapshot": dr_ricardo.crmUf,
            "patientNameSnapshot": patient_maria.name,
            "patientCpfMaskedSnapshot": cpf_maria_masked,
            "issuedAt": past_day.astimezone(timezone.utc),
        }
    )
    await db.examrequest.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_maria.id,
            "appointmentId": appt_realizada.id,
            "authorDoctorId": dr_ricardo.id,
            "urgency": "ROTINA",
            "contentEncrypted": encrypt_json(
                {
                    "clinical_indication": "Investigação de rotina para cefaleia recorrente e rastreamento metabólico anual.",
                    "exams": [
                        {
                            "name": "Exame de Sangue (Hemograma Completo)",
                            "preparation_notes": "Jejum de 8 horas.",
                        },
                        {
                            "name": "Glicemia em Jejum",
                            "preparation_notes": "Jejum de 8 a 12 horas.",
                        },
                    ],
                    "notes": "Trazer resultados na consulta de retorno.",
                }
            ),
            "doctorNameSnapshot": dr_ricardo.name,
            "doctorCrmSnapshot": dr_ricardo.crm,
            "doctorCrmUfSnapshot": dr_ricardo.crmUf,
            "patientNameSnapshot": patient_maria.name,
            "patientCpfMaskedSnapshot": cpf_maria_masked,
            "issuedAt": past_day.astimezone(timezone.utc),
        }
    )
    await db.clinicalreferral.create(
        data={
            "clinicId": clinic_sp.id,
            "patientId": patient_maria.id,
            "appointmentId": appt_realizada.id,
            "authorDoctorId": dr_ricardo.id,
            "targetSpecialty": "Neurologia",
            "targetService": "Ambulatório de Especialidades — Rede de Atenção à Saúde",
            "priority": "ROTINA",
            "contentEncrypted": encrypt_json(
                {
                    "reason": "Avaliação especializada caso cefaleia persista após medidas iniciais.",
                    "clinical_summary": "Paciente de 38 anos com cefaleia tensional recorrente há 2 meses, exame neurológico normal, sem sinais de alarme.",
                    "diagnostic_hypothesis": "Cefaleia tensional primária (G44.2).",
                }
            ),
            "doctorNameSnapshot": dr_ricardo.name,
            "doctorCrmSnapshot": dr_ricardo.crm,
            "doctorCrmUfSnapshot": dr_ricardo.crmUf,
            "patientNameSnapshot": patient_maria.name,
            "patientCpfMaskedSnapshot": cpf_maria_masked,
            "issuedAt": past_day.astimezone(timezone.utc),
        }
    )

    # Receita assinada ICP-Brasil Sandbox (RN-50 a RN-55)
    items = [
        {
            "medication": "Dipirona Monoidratada 500mg comprimido",
            "dosage": "Tomar 1 comprimido por via oral a cada 6 horas se dor ou febre, por até 3 dias.",
            "quantity": "1 caixa (10 comprimidos)",
        }
    ]
    issued_at = past_day.astimezone(timezone.utc)
    presc = await db.prescription.create(
        data={
            "clinicId": clinic_sp.id,
            "appointmentId": appt_realizada.id,
            "doctorId": dr_ricardo.id,
            "patientId": patient_maria.id,
            "issuedAt": issued_at,
            "status": "RASCUNHO",
            "doctorNameSnapshot": dr_ricardo.name,
            "doctorCrmSnapshot": dr_ricardo.crm,
            "doctorCrmUfSnapshot": dr_ricardo.crmUf,
            "patientNameSnapshot": patient_maria.name,
            "patientCpfMaskedSnapshot": mask_cpf(cpf_maria),
            "itemsEncrypted": encrypt_json(items),
        }
    )
    content_hash = _compute_canonical_hash(
        prescription_id=presc.id,
        doctor_name=dr_ricardo.name,
        doctor_crm=dr_ricardo.crm,
        doctor_crm_uf=dr_ricardo.crmUf,
        patient_name=patient_maria.name,
        patient_cpf_masked=mask_cpf(cpf_maria),
        issued_at=issued_at,
        items=items,
    )
    provider = get_signature_provider()
    sig = await provider.sign(
        SignatureRequest(
            prescription_id=presc.id,
            content_hash=content_hash,
            doctor_name=dr_ricardo.name,
            doctor_crm=dr_ricardo.crm,
            doctor_crm_uf=dr_ricardo.crmUf,
            issued_at=issued_at,
        )
    )
    await db.prescription.update(
        where={"id": presc.id},
        data={
            "status": "ASSINADA",
            "contentHash": content_hash,
            "verificationCode": _generate_verification_code(),
            "signatureProvider": sig.provider_name,
            "signatureExternalId": sig.external_id,
            "signatureCertificateInfo": sig.certificate_info,
            "signaturePayload": sig.signature_payload,
            "signedAt": sig.signed_at,
        },
    )

    # Lançamentos financeiros iniciais (Contas a Receber e Contas a Pagar - BRL)
    today_brt = now_brt.date()
    def _due(days_offset: int) -> datetime:
        d = today_brt + timedelta(days=days_offset)
        return datetime(d.year, d.month, d.day, 12, 0, 0, tzinfo=timezone.utc)

    seed_financial = [
        {
            "type": "RECEBER",
            "category": "CONSULTA_PARTICULAR",
            "description": "Consulta Clínica Médica — Maria Eduarda Oliveira",
            "counterparty": "Maria Eduarda Oliveira (Particular)",
            "amountCents": 28000,
            "dueDate": _due(-2),
            "status": "QUITADO",
            "settledAt": past_day.astimezone(timezone.utc),
            "paymentMethod": "PIX",
            "appointmentId": appt_realizada.id,
            "patientId": patient_maria.id,
            "notes": "Recebido no atendimento",
        },
        {
            "type": "RECEBER",
            "category": "EXAME_PARTICULAR",
            "description": "Exame de Sangue (Hemograma Completo) — João Pedro Santos",
            "counterparty": "João Pedro Santos (Particular)",
            "amountCents": 9500,
            "dueDate": _due(0),
            "status": "PENDENTE",
            "paymentMethod": "PIX",
            "patientId": patient_joao.id,
            "notes": "Pagamento previsto no dia da coleta",
        },
        {
            "type": "RECEBER",
            "category": "PLANO_SAUDE_CONSULTA",
            "description": "Repasse de consultas — Plano Unimed (competência atual)",
            "counterparty": "Unimed Seguros",
            "amountCents": 185000,
            "dueDate": _due(15),
            "status": "PENDENTE",
            "paymentMethod": "CONVENIO",
            "notes": "Lote mensal de consultas médicas",
        },
        {
            "type": "RECEBER",
            "category": "PLANO_SAUDE_EXAME",
            "description": "Repasse de exames e procedimentos — Bradesco Saúde",
            "counterparty": "Bradesco Saúde",
            "amountCents": 92000,
            "dueDate": _due(20),
            "status": "PENDENTE",
            "paymentMethod": "CONVENIO",
            "notes": "Exames laboratoriais e de imagem realizados",
        },
        {
            "type": "PAGAR",
            "category": "MATERIAL_EXPEDIENTE",
            "description": "Compra de papel A4, toner e pastas para recepção",
            "counterparty": "Kalunga Comércio",
            "amountCents": 34990,
            "dueDate": _due(-3),
            "status": "QUITADO",
            "settledAt": (now_brt - timedelta(days=3)).astimezone(timezone.utc),
            "paymentMethod": "BOLETO",
            "notes": "NF 45210",
        },
        {
            "type": "PAGAR",
            "category": "MATERIAL_PROCEDIMENTO",
            "description": "Compra de luvas descartáveis, seringas e tubos de coleta",
            "counterparty": "Dental Cremer / MedSupply",
            "amountCents": 78000,
            "dueDate": _due(5),
            "status": "PENDENTE",
            "paymentMethod": "BOLETO",
            "notes": "Reposição de estoque de procedimentos",
        },
        {
            "type": "PAGAR",
            "category": "PATRIMONIO",
            "description": "Aquisição de oxímetro e aparelho de pressão digital",
            "counterparty": "MedEquip Equipamentos",
            "amountCents": 145000,
            "dueDate": _due(10),
            "status": "PENDENTE",
            "paymentMethod": "TRANSFERENCIA",
            "notes": "Equipamentos para consultório 2",
        },
    ]
    for item in seed_financial:
        await db.financialentry.create(
            data={
                "clinicId": clinic_sp.id,
                "createdById": gestor.id,
                **item,
            }
        )

    print("Seed CuidaíMed concluído com sucesso!")


async def run_seed() -> None:
    from prisma import Prisma

    db = Prisma()
    await db.connect()
    try:
        await seed_with_db(db)
    finally:
        await db.disconnect()


if __name__ == "__main__":
    asyncio.run(run_seed())

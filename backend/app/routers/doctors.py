"""Cadastro e gestão de médicos multi-clínica (RN-20 a RN-23, RN-45)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.audit import record_audit
from app.core.database import get_db
from app.core.security import (
    ClinicContext,
    get_clinic_context,
    hash_password,
    require_roles,
    utc_now,
)
from app.schemas.doctor import (
    DoctorCreateRequest,
    DoctorLinkClinicRequest,
    DoctorResponse,
    DoctorScheduleConfig,
    DoctorUpdateRequest,
)

try:
    from prisma import Json as PrismaJson
except Exception:  # pragma: no cover
    def PrismaJson(value: Any) -> Any:  # type: ignore[misc]
        return value

router = APIRouter(prefix="/doctors", tags=["Médicos"])


def _validate_schedule_window(schedule: DoctorScheduleConfig) -> None:
    if schedule.work_start_time >= schedule.work_end_time:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Horário de início do atendimento deve ser anterior ao horário de término.",
        )


def _to_doctor_response(doctor: Any, link: Any | None = None) -> DoctorResponse:
    working_days = None
    if link is not None and link.workingDays is not None:
        working_days = list(link.workingDays) if isinstance(link.workingDays, list) else [1, 2, 3, 4, 5]
    return DoctorResponse(
        id=doctor.id,
        account_id=doctor.accountId,
        user_id=doctor.userId,
        name=doctor.name,
        crm=doctor.crm,
        crm_uf=doctor.crmUf,
        specialty=doctor.specialty,
        email=doctor.email,
        phone=doctor.phone,
        is_active=doctor.isActive,
        deactivated_at=doctor.deactivatedAt,
        clinic_link_id=link.id if link else None,
        clinic_link_active=link.isActive if link else None,
        default_slot_minutes=link.defaultSlotMinutes if link else None,
        working_days=working_days,
        work_start_time=link.workStartTime if link else None,
        work_end_time=link.workEndTime if link else None,
        created_at=doctor.createdAt,
    )


@router.get(
    "",
    response_model=list[DoctorResponse],
    summary="Listar médicos vinculados à clínica ativa (filtrável por especialidade)",
)
async def list_clinic_doctors(
    include_inactive: bool = Query(default=False),
    specialty: str | None = Query(default=None),
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> list[DoctorResponse]:
    where: dict[str, Any] = {"clinicId": ctx.clinic_id}
    if not include_inactive:
        where["isActive"] = True

    links = await db.clinicdoctor.find_many(
        where=where,
        include={"doctor": True},
        order={"createdAt": "asc"},
    )
    specialty_needle = specialty.strip().lower() if specialty and specialty.strip() else None
    results: list[DoctorResponse] = []
    for link in links:
        if not link.doctor:
            continue
        if not include_inactive and not link.doctor.isActive:
            continue
        if specialty_needle and link.doctor.specialty.strip().lower() != specialty_needle:
            continue
        results.append(_to_doctor_response(link.doctor, link))
    return results


@router.get(
    "/account",
    response_model=list[DoctorResponse],
    summary="Listar médicos da conta disponíveis para vínculo multi-clínica (RN-22)",
)
async def list_account_doctors(
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> list[DoctorResponse]:
    doctors = await db.doctor.find_many(
        where={"accountId": ctx.account_id, "isActive": True},
        order={"name": "asc"},
    )
    links = await db.clinicdoctor.find_many(where={"clinicId": ctx.clinic_id})
    link_by_doctor = {link.doctorId: link for link in links}
    return [_to_doctor_response(doc, link_by_doctor.get(doc.id)) for doc in doctors]


@router.post(
    "",
    response_model=DoctorResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Cadastrar médico e vincular à clínica ativa (RN-20, RN-21)",
)
async def create_doctor(
    payload: DoctorCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> DoctorResponse:
    _validate_schedule_window(payload.schedule)

    # RN-21: par CRM + UF é único no sistema
    existing_crm = await db.doctor.find_first(
        where={"crm": payload.crm, "crmUf": payload.crm_uf}
    )
    if existing_crm:
        if existing_crm.accountId == ctx.account_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Médico com CRM {payload.crm}/{payload.crm_uf} já está cadastrado na conta. "
                    "Use a opção de vincular médico existente a esta clínica."
                ),
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Já existe um médico cadastrado no sistema com o CRM {payload.crm}/{payload.crm_uf}.",
        )

    email_normalized = payload.email.strip().lower()
    user = await db.user.find_unique(where={"email": email_normalized})
    if user:
        if user.accountId != ctx.account_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este e-mail pertence a outra conta no sistema.",
            )
        existing_doctor_for_user = await db.doctor.find_first(where={"userId": user.id})
        if existing_doctor_for_user:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este usuário já está associado a outro cadastro de médico.",
            )
    elif payload.password:
        user = await db.user.create(
            data={
                "accountId": ctx.account_id,
                "name": payload.name.strip(),
                "email": email_normalized,
                "passwordHash": hash_password(payload.password),
            }
        )

    doctor = await db.doctor.create(
        data={
            "accountId": ctx.account_id,
            "userId": user.id if user else None,
            "name": payload.name.strip(),
            "crm": payload.crm,
            "crmUf": payload.crm_uf,
            "specialty": payload.specialty.strip(),
            "email": email_normalized,
            "phone": payload.phone,
        }
    )

    link = await db.clinicdoctor.create(
        data={
            "clinicId": ctx.clinic_id,
            "doctorId": doctor.id,
            "defaultSlotMinutes": payload.schedule.default_slot_minutes,
            "workingDays": PrismaJson(payload.schedule.working_days),
            "workStartTime": payload.schedule.work_start_time,
            "workEndTime": payload.schedule.work_end_time,
        }
    )

    if user:
        membership = await db.clinicmembership.find_first(
            where={"clinicId": ctx.clinic_id, "userId": user.id}
        )
        if not membership:
            await db.clinicmembership.create(
                data={
                    "clinicId": ctx.clinic_id,
                    "userId": user.id,
                    "role": "MEDICO",
                }
            )
        elif not membership.isActive:
            await db.clinicmembership.update(
                where={"id": membership.id},
                data={"isActive": True, "deactivatedAt": None},
            )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="DOCTOR",
        entity_id=doctor.id,
        metadata={"crm": f"{doctor.crm}/{doctor.crmUf}"},
    )
    return _to_doctor_response(doctor, link)


@router.post(
    "/{doctor_id}/link",
    response_model=DoctorResponse,
    summary="Vincular médico existente da conta à clínica ativa (RN-22)",
)
async def link_doctor_to_clinic(
    doctor_id: str,
    payload: DoctorLinkClinicRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> DoctorResponse:
    _validate_schedule_window(payload.schedule)

    doctor = await db.doctor.find_first(
        where={"id": doctor_id, "accountId": ctx.account_id}
    )
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Médico não encontrado nesta conta.",
        )

    existing_link = await db.clinicdoctor.find_first(
        where={"clinicId": ctx.clinic_id, "doctorId": doctor.id}
    )
    if existing_link:
        link = await db.clinicdoctor.update(
            where={"id": existing_link.id},
            data={
                "isActive": True,
                "deactivatedAt": None,
                "defaultSlotMinutes": payload.schedule.default_slot_minutes,
                "workingDays": PrismaJson(payload.schedule.working_days),
                "workStartTime": payload.schedule.work_start_time,
                "workEndTime": payload.schedule.work_end_time,
            },
        )
    else:
        link = await db.clinicdoctor.create(
            data={
                "clinicId": ctx.clinic_id,
                "doctorId": doctor.id,
                "defaultSlotMinutes": payload.schedule.default_slot_minutes,
                "workingDays": PrismaJson(payload.schedule.working_days),
                "workStartTime": payload.schedule.work_start_time,
                "workEndTime": payload.schedule.work_end_time,
            }
        )

    if doctor.userId:
        membership = await db.clinicmembership.find_first(
            where={"clinicId": ctx.clinic_id, "userId": doctor.userId}
        )
        if not membership:
            await db.clinicmembership.create(
                data={
                    "clinicId": ctx.clinic_id,
                    "userId": doctor.userId,
                    "role": "MEDICO",
                }
            )
        elif not membership.isActive:
            await db.clinicmembership.update(
                where={"id": membership.id},
                data={"isActive": True, "deactivatedAt": None},
            )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="DOCTOR",
        entity_id=doctor.id,
        metadata={"event": "linked_to_clinic"},
    )
    return _to_doctor_response(doctor, link)


@router.patch(
    "/{doctor_id}",
    response_model=DoctorResponse,
    summary="Atualizar cadastro e horário do médico na clínica ativa",
)
async def update_doctor(
    doctor_id: str,
    payload: DoctorUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> DoctorResponse:
    link = await db.clinicdoctor.find_first(
        where={"clinicId": ctx.clinic_id, "doctorId": doctor_id},
        include={"doctor": True},
    )
    if not link or not link.doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Médico não encontrado nesta clínica.",
        )

    doctor = link.doctor
    new_crm = payload.crm if payload.crm is not None else doctor.crm
    new_uf = payload.crm_uf if payload.crm_uf is not None else doctor.crmUf
    if new_crm != doctor.crm or new_uf != doctor.crmUf:
        clash = await db.doctor.find_first(where={"crm": new_crm, "crmUf": new_uf})
        if clash and clash.id != doctor.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Já existe outro médico cadastrado com o CRM {new_crm}/{new_uf}.",
            )

    doctor_data: dict[str, Any] = {}
    if payload.name is not None:
        doctor_data["name"] = payload.name.strip()
    if payload.crm is not None:
        doctor_data["crm"] = payload.crm
    if payload.crm_uf is not None:
        doctor_data["crmUf"] = payload.crm_uf
    if payload.specialty is not None:
        doctor_data["specialty"] = payload.specialty.strip()
    if payload.phone is not None:
        doctor_data["phone"] = payload.phone
    if payload.is_active is not None:
        doctor_data["isActive"] = payload.is_active
        doctor_data["deactivatedAt"] = None if payload.is_active else utc_now()

    if doctor_data:
        doctor = await db.doctor.update(where={"id": doctor.id}, data=doctor_data)

    if payload.schedule is not None:
        _validate_schedule_window(payload.schedule)
        link = await db.clinicdoctor.update(
            where={"id": link.id},
            data={
                "defaultSlotMinutes": payload.schedule.default_slot_minutes,
                "workingDays": PrismaJson(payload.schedule.working_days),
                "workStartTime": payload.schedule.work_start_time,
                "workEndTime": payload.schedule.work_end_time,
            },
        )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="DOCTOR",
        entity_id=doctor.id,
    )
    return _to_doctor_response(doctor, link)


@router.patch(
    "/{doctor_id}/schedule",
    response_model=DoctorResponse,
    summary="Configurar horário de atendimento e duração padrão do médico (RN-45)",
)
async def update_doctor_schedule(
    doctor_id: str,
    schedule: DoctorScheduleConfig,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "MEDICO")),
    db: Any = Depends(get_db),
) -> DoctorResponse:
    _validate_schedule_window(schedule)
    link = await db.clinicdoctor.find_first(
        where={"clinicId": ctx.clinic_id, "doctorId": doctor_id},
        include={"doctor": True},
    )
    if not link or not link.doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Médico não encontrado nesta clínica.",
        )

    if ctx.role == "MEDICO" and link.doctor.userId != ctx.user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Médico só pode alterar o próprio horário de atendimento.",
        )

    updated_link = await db.clinicdoctor.update(
        where={"id": link.id},
        data={
            "defaultSlotMinutes": schedule.default_slot_minutes,
            "workingDays": PrismaJson(schedule.working_days),
            "workStartTime": schedule.work_start_time,
            "workEndTime": schedule.work_end_time,
        },
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="DOCTOR",
        entity_id=doctor_id,
        metadata={"event": "schedule_updated"},
    )
    return _to_doctor_response(link.doctor, updated_link)


async def _deactivate_doctor_impl(
    doctor_id: str,
    ctx: ClinicContext,
    db: Any,
) -> DoctorResponse:
    """RN-03 e RN-23: nunca excluir fisicamente; sempre inativar preservando histórico."""
    link = await db.clinicdoctor.find_first(
        where={"clinicId": ctx.clinic_id, "doctorId": doctor_id},
        include={"doctor": True},
    )
    if not link or not link.doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Médico não encontrado nesta clínica.",
        )

    now = utc_now()
    appointments_count = await db.appointment.count(where={"doctorId": doctor_id})
    prescriptions_count = await db.prescription.count(where={"doctorId": doctor_id})

    updated_link = await db.clinicdoctor.update(
        where={"id": link.id},
        data={"isActive": False, "deactivatedAt": now},
    )

    doctor = link.doctor
    if doctor.userId:
        await db.clinicmembership.update_many(
            where={"clinicId": ctx.clinic_id, "userId": doctor.userId, "isActive": True},
            data={"isActive": False, "deactivatedAt": now},
        )
        remaining_memberships = await db.clinicmembership.count(
            where={"userId": doctor.userId, "isActive": True}
        )
        if remaining_memberships == 0:
            await db.refreshtoken.update_many(
                where={"userId": doctor.userId, "revokedAt": None},
                data={"revokedAt": now},
            )

    other_active_links = await db.clinicdoctor.count(
        where={"doctorId": doctor_id, "isActive": True}
    )
    if other_active_links == 0:
        doctor = await db.doctor.update(
            where={"id": doctor_id},
            data={"isActive": False, "deactivatedAt": now},
        )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE",
        entity_type="DOCTOR",
        entity_id=doctor_id,
        metadata={
            "appointments_count": appointments_count,
            "prescriptions_count": prescriptions_count,
            "physical_delete_blocked": True,
        },
    )
    return _to_doctor_response(doctor, updated_link)


@router.post(
    "/{doctor_id}/deactivate",
    response_model=DoctorResponse,
    summary="Inativar médico na clínica (RN-23: nunca exclui fisicamente)",
)
async def deactivate_doctor(
    doctor_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> DoctorResponse:
    return await _deactivate_doctor_impl(doctor_id, ctx, db)


@router.delete(
    "/{doctor_id}",
    response_model=DoctorResponse,
    summary="Inativar médico (RN-23/RN-03: redireciona exclusão para inativação segura)",
)
async def delete_doctor_as_inactivate(
    doctor_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> DoctorResponse:
    return await _deactivate_doctor_impl(doctor_id, ctx, db)

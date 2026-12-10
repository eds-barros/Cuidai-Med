"""Gestão multi-clínica e controle de perfis por clínica (RN-00, RN-03, RN-10 a RN-13)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.audit import record_audit
from app.core.database import get_db
from app.core.procedures_defaults import seed_default_procedures_for_clinic
from app.core.specialties_defaults import seed_default_specialties_for_clinic
from app.core.security import (
    ClinicContext,
    get_clinic_context,
    get_current_user,
    hash_password,
    require_roles,
    utc_now,
)
from app.schemas.clinic import (
    ClinicCreateRequest,
    ClinicMemberCreateRequest,
    ClinicMemberResponse,
    ClinicMemberUpdateRequest,
    ClinicResponse,
    ClinicUpdateRequest,
)

router = APIRouter(prefix="/clinics", tags=["Clínicas e Perfis"])


def _to_clinic_response(clinic: Any) -> ClinicResponse:
    return ClinicResponse(
        id=clinic.id,
        account_id=clinic.accountId,
        name=clinic.name,
        phone=clinic.phone,
        timezone=clinic.timezone,
        reminder_channel=str(clinic.reminderChannel),
        reminder_hours_before=clinic.reminderHoursBefore,
        is_active=clinic.isActive,
        deactivated_at=clinic.deactivatedAt,
        created_at=clinic.createdAt,
    )


@router.get("", response_model=list[ClinicResponse], summary="Listar clínicas do usuário")
async def list_user_clinics(
    user: Any = Depends(get_current_user),
) -> list[ClinicResponse]:
    clinics = [
        m.clinic
        for m in (user.memberships or [])
        if m.isActive and m.clinic is not None and m.clinic.isActive
    ]
    return [_to_clinic_response(c) for c in clinics]


@router.post(
    "",
    response_model=ClinicResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Criar nova clínica na conta (RN-10)",
)
async def create_clinic(
    payload: ClinicCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ClinicResponse:
    clinic = await db.clinic.create(
        data={
            "accountId": ctx.account_id,
            "name": payload.name.strip(),
            "phone": payload.phone.strip() if payload.phone else None,
            "reminderChannel": payload.reminder_channel,
            "reminderHoursBefore": payload.reminder_hours_before,
        }
    )
    await seed_default_specialties_for_clinic(db, clinic.id)
    await seed_default_procedures_for_clinic(db, clinic.id)
    await db.clinicmembership.create(
        data={
            "clinicId": clinic.id,
            "userId": ctx.user.id,
            "role": "GESTOR",
        }
    )
    await record_audit(
        db,
        clinic_id=clinic.id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="CLINIC",
        entity_id=clinic.id,
        metadata={"name": clinic.name},
    )
    return _to_clinic_response(clinic)


@router.get("/current", response_model=ClinicResponse, summary="Detalhes da clínica ativa")
async def get_current_clinic(
    ctx: ClinicContext = Depends(get_clinic_context),
) -> ClinicResponse:
    return _to_clinic_response(ctx.clinic)


@router.patch(
    "/current",
    response_model=ClinicResponse,
    summary="Atualizar configurações da clínica ativa (Gestor)",
)
async def update_current_clinic(
    payload: ClinicUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ClinicResponse:
    data: dict[str, Any] = {}
    if payload.name is not None:
        data["name"] = payload.name.strip()
    if payload.phone is not None:
        data["phone"] = payload.phone.strip() or None
    if payload.reminder_channel is not None:
        data["reminderChannel"] = payload.reminder_channel
    if payload.reminder_hours_before is not None:
        data["reminderHoursBefore"] = payload.reminder_hours_before

    if not data:
        return _to_clinic_response(ctx.clinic)

    updated = await db.clinic.update(where={"id": ctx.clinic_id}, data=data)
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="CLINIC",
        entity_id=ctx.clinic_id,
        metadata={"fields": list(data.keys())},
    )
    return _to_clinic_response(updated)


@router.post(
    "/current/deactivate",
    response_model=ClinicResponse,
    summary="Inativar clínica atual (RN-03: sem exclusão física)",
)
async def deactivate_current_clinic(
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ClinicResponse:
    active_count = await db.clinic.count(
        where={"accountId": ctx.account_id, "isActive": True}
    )
    if active_count <= 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Não é possível inativar a única clínica ativa da conta.",
        )

    updated = await db.clinic.update(
        where={"id": ctx.clinic_id},
        data={"isActive": False, "deactivatedAt": utc_now()},
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE",
        entity_type="CLINIC",
        entity_id=ctx.clinic_id,
    )
    return _to_clinic_response(updated)


@router.get(
    "/current/members",
    response_model=list[ClinicMemberResponse],
    summary="Listar membros e perfis da clínica ativa",
)
async def list_clinic_members(
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> list[ClinicMemberResponse]:
    memberships = await db.clinicmembership.find_many(
        where={"clinicId": ctx.clinic_id},
        include={"user": True},
        order={"createdAt": "asc"},
    )
    return [
        ClinicMemberResponse(
            membership_id=m.id,
            clinic_id=m.clinicId,
            user_id=m.userId,
            name=m.user.name if m.user else "",
            email=m.user.email if m.user else "",
            role=str(m.role),
            is_active=m.isActive,
            created_at=m.createdAt,
        )
        for m in memberships
    ]


@router.post(
    "/current/members",
    response_model=ClinicMemberResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Adicionar ou vincular usuário à clínica ativa com perfil (RN-11)",
)
async def add_clinic_member(
    payload: ClinicMemberCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ClinicMemberResponse:
    email_normalized = payload.email.strip().lower()
    user = await db.user.find_unique(where={"email": email_normalized})

    if user:
        if user.accountId != ctx.account_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este e-mail pertence a outra conta no sistema.",
            )
    else:
        if not payload.password:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Senha inicial obrigatória para criar um novo usuário.",
            )
        user = await db.user.create(
            data={
                "accountId": ctx.account_id,
                "name": payload.name.strip(),
                "email": email_normalized,
                "passwordHash": hash_password(payload.password),
            }
        )

    existing_membership = await db.clinicmembership.find_first(
        where={"clinicId": ctx.clinic_id, "userId": user.id}
    )
    if existing_membership:
        if existing_membership.isActive:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Usuário já possui vínculo ativo nesta clínica.",
            )
        membership = await db.clinicmembership.update(
            where={"id": existing_membership.id},
            data={"role": payload.role, "isActive": True, "deactivatedAt": None},
        )
    else:
        membership = await db.clinicmembership.create(
            data={
                "clinicId": ctx.clinic_id,
                "userId": user.id,
                "role": payload.role,
            }
        )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="CLINIC",
        entity_id=membership.id,
        metadata={"event": "member_added", "role": payload.role, "member_user_id": user.id},
    )

    return ClinicMemberResponse(
        membership_id=membership.id,
        clinic_id=membership.clinicId,
        user_id=user.id,
        name=user.name,
        email=user.email,
        role=str(membership.role),
        is_active=membership.isActive,
        created_at=membership.createdAt,
    )


@router.patch(
    "/current/members/{membership_id}",
    response_model=ClinicMemberResponse,
    summary="Atualizar perfil ou inativar vínculo de membro na clínica (RN-03, RN-11)",
)
async def update_clinic_member(
    membership_id: str,
    payload: ClinicMemberUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ClinicMemberResponse:
    membership = await db.clinicmembership.find_first(
        where={"id": membership_id, "clinicId": ctx.clinic_id},
        include={"user": True},
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vínculo não encontrado nesta clínica.",
        )

    data: dict[str, Any] = {}
    if payload.role is not None:
        if (
            membership.userId == ctx.user.id
            and str(membership.role) == "GESTOR"
            and payload.role != "GESTOR"
        ):
            other_gestors = await db.clinicmembership.count(
                where={"clinicId": ctx.clinic_id, "role": "GESTOR", "isActive": True}
            )
            if other_gestors <= 1:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Não é possível alterar o próprio perfil sendo o único Gestor ativo da clínica.",
                )
        data["role"] = payload.role
    if payload.is_active is not None:
        if not payload.is_active and membership.userId == ctx.user.id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Você não pode inativar o próprio acesso de Gestor.",
            )
        data["isActive"] = payload.is_active
        data["deactivatedAt"] = None if payload.is_active else utc_now()

    updated = await db.clinicmembership.update(
        where={"id": membership.id},
        data=data,
        include={"user": True},
    )
    if payload.is_active is False:
        remaining_memberships = await db.clinicmembership.count(
            where={"userId": membership.userId, "isActive": True}
        )
        if remaining_memberships == 0:
            await db.refreshtoken.update_many(
                where={"userId": membership.userId, "revokedAt": None},
                data={"revokedAt": utc_now()},
            )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE" if payload.is_active is False else "UPDATE",
        entity_type="CLINIC",
        entity_id=membership.id,
        metadata={"fields": list(data.keys())},
    )
    return ClinicMemberResponse(
        membership_id=updated.id,
        clinic_id=updated.clinicId,
        user_id=updated.userId,
        name=updated.user.name if updated.user else "",
        email=updated.user.email if updated.user else "",
        role=str(updated.role),
        is_active=updated.isActive,
        created_at=updated.createdAt,
    )

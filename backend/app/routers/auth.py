"""Rotas de autenticação: cadastro inicial de conta/clínica, login, refresh e logout."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.core.audit import record_audit
from app.core.database import get_db
from app.core.procedures_defaults import seed_default_procedures_for_clinic
from app.core.rate_limit import rate_limit
from app.core.specialties_defaults import seed_default_specialties_for_clinic
from app.core.security import (
    create_access_token,
    create_refresh_token,
    ensure_utc,
    get_current_user,
    hash_password,
    hash_token,
    utc_now,
    verify_password,
)
from app.schemas.auth import (
    ClinicMembershipSummary,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterAccountRequest,
    TokenResponse,
    UserProfileResponse,
)

router = APIRouter(prefix="/auth", tags=["Autenticação"])

# Hash Argon2id fictício usado quando o e-mail não existe (mitiga timing side-channel no login)
_DUMMY_PASSWORD_HASH = hash_password("cuidaimed-dummy-timing-shield-2026")


def _build_user_profile(user: Any) -> UserProfileResponse:
    clinics = [
        ClinicMembershipSummary(
            clinic_id=m.clinicId,
            clinic_name=m.clinic.name if m.clinic else "",
            role=str(m.role),
            is_active=bool(m.isActive and (m.clinic.isActive if m.clinic else True)),
        )
        for m in (user.memberships or [])
        if m.isActive and m.clinic is not None and m.clinic.isActive
    ]
    doctor_id = user.doctorProfile.id if getattr(user, "doctorProfile", None) else None
    return UserProfileResponse(
        id=user.id,
        account_id=user.accountId,
        name=user.name,
        email=user.email,
        doctor_id=doctor_id,
        clinics=clinics,
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Criar nova conta com clínica inicial e usuário Gestor",
    dependencies=[Depends(rate_limit("auth_register", limit=15, window_seconds=60))],
)
async def register_account(
    payload: RegisterAccountRequest,
    db: Any = Depends(get_db),
) -> TokenResponse:
    email_normalized = payload.email.strip().lower()
    existing = await db.user.find_unique(where={"email": email_normalized})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um usuário cadastrado com este e-mail.",
        )

    account = await db.account.create(data={"name": payload.account_name.strip()})
    clinic = await db.clinic.create(
        data={
            "accountId": account.id,
            "name": payload.clinic_name.strip(),
            "phone": payload.clinic_phone.strip() if payload.clinic_phone else None,
        }
    )
    await seed_default_specialties_for_clinic(db, clinic.id)
    await seed_default_procedures_for_clinic(db, clinic.id)
    user = await db.user.create(
        data={
            "accountId": account.id,
            "name": payload.user_name.strip(),
            "email": email_normalized,
            "passwordHash": hash_password(payload.password),
        }
    )
    await db.clinicmembership.create(
        data={
            "clinicId": clinic.id,
            "userId": user.id,
            "role": "GESTOR",
        }
    )
    await record_audit(
        db,
        clinic_id=clinic.id,
        user_id=user.id,
        action="CREATE",
        entity_type="CLINIC",
        entity_id=clinic.id,
        metadata={"event": "account_registration"},
    )

    loaded_user = await db.user.find_unique(
        where={"id": user.id},
        include={"memberships": {"include": {"clinic": True}}, "doctorProfile": True},
    )
    access_token, expires_in = create_access_token(
        user_id=user.id, account_id=account.id
    )
    refresh_token = await create_refresh_token(db, user_id=user.id)
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=_build_user_profile(loaded_user),
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Autenticar usuário",
    dependencies=[Depends(rate_limit("auth_login", limit=20, window_seconds=60))],
)
async def login(payload: LoginRequest, db: Any = Depends(get_db)) -> TokenResponse:
    email_normalized = payload.email.strip().lower()
    user = await db.user.find_unique(
        where={"email": email_normalized},
        include={"memberships": {"include": {"clinic": True}}, "doctorProfile": True},
    )
    if not user:
        verify_password(payload.password, _DUMMY_PASSWORD_HASH)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos.",
        )
    if not user.isActive or not verify_password(payload.password, user.passwordHash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos.",
        )

    access_token, expires_in = create_access_token(
        user_id=user.id, account_id=user.accountId
    )
    refresh_token = await create_refresh_token(db, user_id=user.id)
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=_build_user_profile(user),
    )


@router.post(
    "/refresh",
    response_model=TokenResponse,
    summary="Renovar access token via refresh token (com rotação)",
    dependencies=[Depends(rate_limit("auth_refresh", limit=30, window_seconds=60))],
)
async def refresh_tokens(
    payload: RefreshRequest, db: Any = Depends(get_db)
) -> TokenResponse:
    token_hash = hash_token(payload.refresh_token)
    stored = await db.refreshtoken.find_unique(where={"tokenHash": token_hash})
    if not stored:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token inválido ou revogado.",
        )
    if stored.revokedAt is not None:
        # Detecção de reuso de refresh token rotacionado: revoga todas as sessões ativas do usuário
        await db.refreshtoken.update_many(
            where={"userId": stored.userId, "revokedAt": None},
            data={"revokedAt": utc_now()},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token inválido ou revogado. Por segurança, todas as sessões foram encerradas.",
        )
    if ensure_utc(stored.expiresAt) <= utc_now():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token expirado. Faça login novamente.",
        )

    user = await db.user.find_unique(
        where={"id": stored.userId},
        include={"memberships": {"include": {"clinic": True}}, "doctorProfile": True},
    )
    if not user or not user.isActive:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuário inativo.",
        )

    # Rotação segura: revoga o token antigo e emite um novo par
    await db.refreshtoken.update(
        where={"id": stored.id},
        data={"revokedAt": utc_now()},
    )
    access_token, expires_in = create_access_token(
        user_id=user.id, account_id=user.accountId
    )
    new_refresh_token = await create_refresh_token(db, user_id=user.id)
    return TokenResponse(
        access_token=access_token,
        refresh_token=new_refresh_token,
        expires_in=expires_in,
        user=_build_user_profile(user),
    )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Revogar refresh token",
)
async def logout(payload: LogoutRequest, db: Any = Depends(get_db)) -> Response:
    token_hash = hash_token(payload.refresh_token)
    stored = await db.refreshtoken.find_unique(where={"tokenHash": token_hash})
    if stored and stored.revokedAt is None:
        await db.refreshtoken.update(
            where={"id": stored.id},
            data={"revokedAt": utc_now()},
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=UserProfileResponse, summary="Dados do usuário autenticado")
async def get_me(user: Any = Depends(get_current_user)) -> UserProfileResponse:
    return _build_user_profile(user)

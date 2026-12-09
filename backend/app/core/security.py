"""Autenticação JWT + Refresh Token, hash Argon2id e controle de acesso multi-clínica (RN-00, RN-11)."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings
from app.core.database import get_db

_ph = PasswordHasher()
_bearer = HTTPBearer(auto_error=False)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return _ph.verify(password_hash, plain_password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_access_token(*, user_id: str, account_id: str) -> tuple[str, int]:
    settings = get_settings()
    now = utc_now()
    expires_delta = timedelta(minutes=settings.access_token_expire_minutes)
    exp = now + expires_delta
    payload = {
        "sub": user_id,
        "account_id": account_id,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "jti": str(uuid.uuid4()),
    }
    token = jwt.encode(
        payload,
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    return token, int(expires_delta.total_seconds())


async def create_refresh_token(db: Any, *, user_id: str) -> str:
    settings = get_settings()
    raw_token = secrets.token_urlsafe(48)
    expires_at = utc_now() + timedelta(days=settings.refresh_token_expire_days)
    await db.refreshtoken.create(
        data={
            "userId": user_id,
            "tokenHash": hash_token(raw_token),
            "expiresAt": expires_at,
        }
    )
    return raw_token


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sessão expirada. Faça login novamente ou renove o token.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de acesso inválido.",
        ) from exc

    if payload.get("type") != "access" or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de acesso inválido.",
        )
    return payload


@dataclass
class ClinicContext:
    user: Any
    clinic: Any
    clinic_id: str
    role: str
    account_id: str


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Any = Depends(get_db),
) -> Any:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Autenticação obrigatória.",
        )
    payload = decode_access_token(credentials.credentials)
    user = await db.user.find_unique(
        where={"id": payload["sub"]},
        include={"memberships": {"include": {"clinic": True}}, "doctorProfile": True},
    )
    if not user or not user.isActive:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuário inativo ou não encontrado.",
        )
    return user


async def get_clinic_context(
    user: Any = Depends(get_current_user),
    x_clinic_id: str | None = Header(default=None, alias="X-Clinic-Id"),
) -> ClinicContext:
    """Resolve e valida o contexto multi-clínica (RN-00)."""
    active_memberships = [
        m
        for m in (user.memberships or [])
        if m.isActive and m.clinic is not None and m.clinic.isActive
    ]

    if not active_memberships:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Usuário não possui vínculo ativo em nenhuma clínica.",
        )

    if x_clinic_id:
        match = next((m for m in active_memberships if m.clinicId == x_clinic_id), None)
        if not match:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Acesso negado: você não tem permissão para acessar os dados desta clínica.",
            )
        return ClinicContext(
            user=user,
            clinic=match.clinic,
            clinic_id=match.clinicId,
            role=str(match.role),
            account_id=user.accountId,
        )

    if len(active_memberships) == 1:
        only = active_memberships[0]
        return ClinicContext(
            user=user,
            clinic=only.clinic,
            clinic_id=only.clinicId,
            role=str(only.role),
            account_id=user.accountId,
        )

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Cabeçalho X-Clinic-Id é obrigatório quando o usuário atua em mais de uma clínica.",
    )


def require_roles(*allowed_roles: str) -> Callable[..., Any]:
    async def _guard(ctx: ClinicContext = Depends(get_clinic_context)) -> ClinicContext:
        if ctx.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Perfil sem permissão para executar esta operação.",
            )
        return ctx

    return _guard


async def get_current_doctor_in_clinic(
    ctx: ClinicContext = Depends(require_roles("MEDICO")),
    db: Any = Depends(get_db),
) -> tuple[ClinicContext, Any]:
    """Garante que o usuário autenticado é um Médico ativo vinculado à clínica atual (RN-12)."""
    doctor = await db.doctor.find_first(
        where={"userId": ctx.user.id, "isActive": True}
    )
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Perfil médico ativo não encontrado para este usuário.",
        )
    link = await db.clinicdoctor.find_first(
        where={"clinicId": ctx.clinic_id, "doctorId": doctor.id, "isActive": True}
    )
    if not link:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Médico não possui vínculo ativo nesta clínica.",
        )
    return ctx, doctor

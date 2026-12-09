"""Camada isolada de assinatura digital ICP-Brasil em nuvem (RN-52)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class SignatureRequest:
    prescription_id: str
    content_hash: str
    doctor_name: str
    doctor_crm: str
    doctor_crm_uf: str
    issued_at: datetime


@dataclass(frozen=True)
class SignatureResult:
    provider_name: str
    external_id: str
    certificate_info: str
    signature_payload: str
    signed_at: datetime


class SignatureProvider(ABC):
    """Interface abstrata para provedores ICP-Brasil em nuvem (ex.: Vidaas, BirdID, SafeID)."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        raise NotImplementedError

    @abstractmethod
    async def sign(self, request: SignatureRequest) -> SignatureResult:
        """Assina o digest SHA-256 da receita usando certificado ICP-Brasil em nuvem."""
        raise NotImplementedError

    @abstractmethod
    async def verify(self, *, content_hash: str, signature_payload: str) -> bool:
        """Verifica se a assinatura armazenada corresponde integralmente ao digest da receita."""
        raise NotImplementedError

"""Adaptador Sandbox ICP-Brasil em nuvem para desenvolvimento local e testes (RN-52)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import uuid
from datetime import datetime, timezone

from app.core.config import get_settings
from app.services.signature.base import (
    SignatureProvider,
    SignatureRequest,
    SignatureResult,
)


class MockICPBrasilProvider(SignatureProvider):
    """Simula assinatura ICP-Brasil em nuvem com envelope verificável criptograficamente.

    Substituível por um adaptador real (BirdID, Vidaas, SafeID, Soluti) sem alterar
    nenhuma regra de negócio ou rota fora desta pasta.
    """

    @property
    def provider_name(self) -> str:
        return "mock_icp_brasil"

    def _signing_secret(self) -> bytes:
        return f"icp-sandbox:{get_settings().jwt_secret_key}".encode("utf-8")

    async def sign(self, request: SignatureRequest) -> SignatureResult:
        signed_at = datetime.now(timezone.utc)
        external_id = f"icp-mock-{uuid.uuid4().hex[:16]}"
        certificate_info = (
            f"CN={request.doctor_name}:CRM-{request.doctor_crm}/{request.doctor_crm_uf}, "
            "OU=Certificado Médico em Nuvem (Sandbox), O=ICP-Brasil, C=BR"
        )
        mac = hmac.new(
            self._signing_secret(),
            f"{request.content_hash}:{external_id}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        envelope = {
            "alg": "HMAC-SHA256-ICP-SANDBOX",
            "provider": self.provider_name,
            "external_id": external_id,
            "content_hash": request.content_hash,
            "certificate_info": certificate_info,
            "signed_at": signed_at.isoformat(),
            "signature": mac,
        }
        payload_b64 = base64.urlsafe_b64encode(
            json.dumps(envelope, separators=(",", ":"), sort_keys=True).encode("utf-8")
        ).decode("ascii")

        return SignatureResult(
            provider_name=self.provider_name,
            external_id=external_id,
            certificate_info=certificate_info,
            signature_payload=payload_b64,
            signed_at=signed_at,
        )

    async def verify(self, *, content_hash: str, signature_payload: str) -> bool:
        try:
            raw = base64.urlsafe_b64decode(signature_payload.encode("ascii")).decode("utf-8")
            envelope = json.loads(raw)
            if envelope.get("content_hash") != content_hash:
                return False
            external_id = envelope.get("external_id", "")
            expected = hmac.new(
                self._signing_secret(),
                f"{content_hash}:{external_id}".encode("utf-8"),
                hashlib.sha256,
            ).hexdigest()
            return hmac.compare_digest(expected, str(envelope.get("signature", "")))
        except Exception:
            return False

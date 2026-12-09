from __future__ import annotations

from app.core.config import get_settings
from app.services.signature.base import SignatureProvider
from app.services.signature.mock_icp import MockICPBrasilProvider


def get_signature_provider() -> SignatureProvider:
    provider_name = get_settings().signature_provider.strip().lower()
    if provider_name == "mock_icp_brasil":
        return MockICPBrasilProvider()
    raise ValueError(
        f"Provedor de assinatura ICP-Brasil não suportado: '{provider_name}'."
    )

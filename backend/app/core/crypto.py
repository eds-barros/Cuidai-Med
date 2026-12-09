"""Criptografia em repouso (RN-02 - LGPD art. 11) e índice cego para CPF (RN-31)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from typing import Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import get_settings


def _derive_aes_key() -> bytes:
    raw = get_settings().data_encryption_key.encode("utf-8")
    try:
        decoded = base64.urlsafe_b64decode(raw)
        if len(decoded) == 32:
            return decoded
    except Exception:
        pass
    return hashlib.sha256(raw).digest()


def encrypt_text(plaintext: str) -> str:
    """Criptografa texto com AES-256-GCM e nonce aleatório de 96 bits."""
    key = _derive_aes_key()
    aesgcm = AESGCM(key)
    nonce = os.urandom(12)
    ciphertext = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), None)
    token = base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")
    return f"v1:{token}"


def decrypt_text(token: str) -> str:
    """Descriptografa texto cifrado com encrypt_text."""
    if not token.startswith("v1:"):
        raise ValueError("Formato de dado criptografado inválido.")
    raw = base64.urlsafe_b64decode(token[3:].encode("ascii"))
    nonce, ciphertext = raw[:12], raw[12:]
    key = _derive_aes_key()
    aesgcm = AESGCM(key)
    plaintext = aesgcm.decrypt(nonce, ciphertext, None)
    return plaintext.decode("utf-8")


def encrypt_json(payload: Any) -> str:
    serialized = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    return encrypt_text(serialized)


def decrypt_json(token: str) -> Any:
    return json.loads(decrypt_text(token))


def blind_index_cpf(clinic_id: str, normalized_cpf: str) -> str:
    """Gera HMAC-SHA256 determinístico por clínica para detectar duplicidade sem expor CPF."""
    secret = get_settings().blind_index_key.encode("utf-8")
    message = f"{clinic_id}:{normalized_cpf}".encode("utf-8")
    return hmac.new(secret, message, hashlib.sha256).hexdigest()


def format_cpf(normalized_cpf: str) -> str:
    digits = "".join(ch for ch in normalized_cpf if ch.isdigit())
    if len(digits) != 11:
        return normalized_cpf
    return f"{digits[:3]}.{digits[3:6]}.{digits[6:9]}-{digits[9:]}"


def mask_cpf(normalized_cpf: str) -> str:
    digits = "".join(ch for ch in normalized_cpf if ch.isdigit())
    if len(digits) != 11:
        return "***.***.***-**"
    return f"***.{digits[3:6]}.{digits[6:9]}-**"

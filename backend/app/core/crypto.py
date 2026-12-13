import base64
import hashlib
import hmac
import os
from collections.abc import Mapping

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def _key(key_id: str, keys: Mapping[str, str]) -> bytes:
    raw = base64.urlsafe_b64decode(keys[key_id] + "=" * (-len(keys[key_id]) % 4))
    if len(raw) != 32:
        raise ValueError("Encryption keys must decode to 32 bytes")
    return raw


def encrypt(value: str, keys: Mapping[str, str], active_key_id: str) -> bytes:
    # A fresh random nonce every time. It is stored in the clear, so it must never be derived from
    # the value: a hash of a 10-digit account number can be reversed by trying every number.
    nonce = os.urandom(12)
    ciphertext = AESGCM(_key(active_key_id, keys)).encrypt(
        nonce, value.encode(), active_key_id.encode()
    )
    encoded_nonce = base64.urlsafe_b64encode(nonce).decode()
    encoded_ciphertext = base64.urlsafe_b64encode(ciphertext).decode()
    return f"{active_key_id}:{encoded_nonce}:{encoded_ciphertext}".encode()


def decrypt(value: bytes, keys: Mapping[str, str]) -> str:
    key_id, nonce, ciphertext = value.decode().split(":", 2)
    plain = AESGCM(_key(key_id, keys)).decrypt(
        base64.urlsafe_b64decode(nonce), base64.urlsafe_b64decode(ciphertext), key_id.encode()
    )
    return plain.decode()


def hmac_value(value: str, secret: str) -> str:
    return hmac.new(secret.encode(), value.encode(), hashlib.sha256).hexdigest()

"""Field encryption: random nonces, and values written before them still decrypt."""

import base64
import hashlib

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.crypto import decrypt, encrypt

KEYS = {"k1": base64.urlsafe_b64encode(bytes(range(32))).decode()}
NUMBER = "0123456789"  # a made-up account number


def test_round_trips() -> None:
    assert decrypt(encrypt(NUMBER, KEYS, "k1"), KEYS) == NUMBER


def test_the_same_value_encrypts_differently_each_time() -> None:
    first, second = encrypt(NUMBER, KEYS, "k1"), encrypt(NUMBER, KEYS, "k1")
    assert first != second
    assert first.split(b":")[1] != second.split(b":")[1]


def test_the_stored_nonce_is_not_a_hash_of_the_value() -> None:
    nonce = base64.urlsafe_b64decode(encrypt(NUMBER, KEYS, "k1").split(b":")[1])
    assert nonce != hashlib.sha256(NUMBER.encode()).digest()[:12]


def test_values_stored_with_the_old_hash_nonce_still_decrypt() -> None:
    nonce = hashlib.sha256(NUMBER.encode()).digest()[:12]
    key = base64.urlsafe_b64decode(KEYS["k1"])
    ciphertext = AESGCM(key).encrypt(nonce, NUMBER.encode(), b"k1")
    stored = (
        f"k1:{base64.urlsafe_b64encode(nonce).decode()}:"
        f"{base64.urlsafe_b64encode(ciphertext).decode()}"
    ).encode()
    assert decrypt(stored, KEYS) == NUMBER

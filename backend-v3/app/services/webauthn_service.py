"""
Clyro Med v3.0 — passkeys (WebAuthn) e MFA (Etapa 5, B5).

Tabelas da Etapa 4: `webauthn_credentials`, `webauthn_challenges`
e `mfa_sessions`. Fluxo:
  registro: begin -> challenge (kind='registration', uso único,
            expira em 5 min) -> complete -> credencial persistida.
  login:    begin (por e-mail) -> challenge (kind='authentication')
            -> complete -> counter atualizado, last_used_at marcado
            e sessão MFA registrada em `mfa_sessions`
            (verified_until = agora + 8 h).
Desafio expirado ou reutilizado é rejeitado (a linha do desafio é
removida ao consumir; segunda tentativa não encontra o desafio).

Dependência: `webauthn` (py_webauthn, ver requirements.txt). Sem a
biblioteca instalada ou sem WEBAUTHN_RP_ID/WEBAUTHN_ORIGIN
configurados, os endpoints respondem 503 honestamente — nunca há
fallback para verificação mock. A chave pública e o credential_id
são guardados em base64url; o desafio nunca é devolvido ao cliente
depois de criado (só dentro das options do begin).
"""
import base64
import logging
import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from app.core.config import get_settings
from app.core.supabase_client import require_supabase_client

logger = logging.getLogger(__name__)

CHALLENGE_TTL = timedelta(minutes=5)
MFA_SESSION_TTL = timedelta(hours=8)


class WebAuthnUnavailable(RuntimeError):
    """Biblioteca ou configuração WebAuthn ausente (vira 503)."""


class WebAuthnError(ValueError):
    """Desafio inválido/expirado ou resposta inválida (vira 400/401)."""


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def _load_lib():
    try:
        from webauthn import (  # type: ignore[import-not-found]
            generate_authentication_options,
            generate_registration_options,
            verify_authentication_response,
            verify_registration_response,
        )
        from webauthn.helpers import base64url_to_bytes  # type: ignore[import-not-found]
        from webauthn.helpers.cose import COSEAlgorithmIdentifier  # type: ignore[import-not-found]
        from webauthn.helpers.structs import (  # type: ignore[import-not-found]
            AuthenticatorSelectionCriteria,
            PublicKeyCredentialDescriptor,
            ResidentKeyRequirement,
            UserVerificationRequirement,
        )
    except ImportError as exc:
        raise WebAuthnUnavailable(
            "Biblioteca 'webauthn' não instalada no servidor."
        ) from exc
    return {
        "generate_registration_options": generate_registration_options,
        "verify_registration_response": verify_registration_response,
        "generate_authentication_options": generate_authentication_options,
        "verify_authentication_response": verify_authentication_response,
        "base64url_to_bytes": base64url_to_bytes,
        "COSEAlgorithmIdentifier": COSEAlgorithmIdentifier,
        "AuthenticatorSelectionCriteria": AuthenticatorSelectionCriteria,
        "PublicKeyCredentialDescriptor": PublicKeyCredentialDescriptor,
        "ResidentKeyRequirement": ResidentKeyRequirement,
        "UserVerificationRequirement": UserVerificationRequirement,
    }


def _rp_config():
    settings = get_settings()
    if not settings.webauthn_rp_id or not settings.webauthn_origin:
        raise WebAuthnUnavailable(
            "WebAuthn não configurado no servidor "
            "(WEBAUTHN_RP_ID e WEBAUTHN_ORIGIN)."
        )
    return settings


def _store_challenge(client, user_id: str, challenge: str, kind: str) -> None:
    client.table("webauthn_challenges").upsert(
        {"user_id": user_id, "challenge": challenge, "kind": kind},
        on_conflict="user_id",
    ).execute()


def _consume_challenge(client, user_id: str, kind: str) -> str:
    """Lê e remove o desafio (uso único). Levanta se ausente/expirado."""
    res = (
        client.table("webauthn_challenges")
        .select("*")
        .eq("user_id", user_id)
        .eq("kind", kind)
        .single()
        .execute()
    )
    row = res.data
    if not row:
        raise WebAuthnError("Desafio inexistente ou já utilizado.")
    # Remove antes de validar a resposta: tentativa não pode ser repetida.
    client.table("webauthn_challenges").delete().eq("user_id", user_id).eq("kind", kind).execute()
    created = datetime.fromisoformat(str(row["created_at"]).replace("Z", "+00:00"))
    if datetime.now(timezone.utc) - created > CHALLENGE_TTL:
        raise WebAuthnError("Desafio expirado. Inicie o fluxo novamente.")
    return str(row["challenge"])


class WebAuthnService:
    def begin_registration(self, user_id: str, email: str, display_name: str) -> dict:
        lib = _load_lib()
        settings = _rp_config()
        client = require_supabase_client()
        existing = (
            client.table("webauthn_credentials")
            .select("credential_id")
            .eq("user_id", user_id)
            .is_("revoked_at", "null")
            .execute()
        )
        options = lib["generate_registration_options"](
            rp_id=settings.webauthn_rp_id,
            rp_name=settings.webauthn_rp_name,
            user_id=user_id.encode("utf-8"),
            user_name=email,
            user_display_name=display_name or email,
            exclude_credentials=[
                lib["PublicKeyCredentialDescriptor"](
                    id=lib["base64url_to_bytes"](c["credential_id"])
                )
                for c in (existing.data or [])
            ],
            authenticator_selection=lib["AuthenticatorSelectionCriteria"](
                resident_key=lib["ResidentKeyRequirement"].PREFERRED,
                user_verification=lib["UserVerificationRequirement"].PREFERRED,
            ),
            supported_pub_key_algs=[
                lib["COSEAlgorithmIdentifier"].ECDSA_SHA_256,
                lib["COSEAlgorithmIdentifier"].RSASSA_PKCS1_v1_5_SHA_256,
            ],
        )
        _store_challenge(client, user_id, _b64url(options.challenge), "registration")
        return {
            "rp": {"id": options.rp.id, "name": options.rp.name},
            "user": {
                "id": _b64url(options.user.id),
                "name": options.user.name,
                "displayName": options.user.display_name,
            },
            "challenge": _b64url(options.challenge),
            "pubKeyCredParams": [
                {"type": p.type, "alg": p.alg} for p in options.pub_key_cred_params
            ],
            "timeout": options.timeout,
            "excludeCredentials": [
                {"id": _b64url(c.id), "type": c.type}
                for c in (options.exclude_credentials or [])
            ],
            "authenticatorSelection": {
                "residentKey": options.authenticator_selection.resident_key.value,
                "userVerification": options.authenticator_selection.user_verification.value,
            },
            "attestation": options.attestation.value,
        }

    def complete_registration(self, user_id: str, response: dict, device_name: str) -> dict:
        lib = _load_lib()
        settings = _rp_config()
        client = require_supabase_client()
        challenge = _consume_challenge(client, user_id, "registration")
        try:
            verified = lib["verify_registration_response"](
                credential=response,
                expected_challenge=lib["base64url_to_bytes"](challenge),
                expected_rp_id=settings.webauthn_rp_id,
                expected_origin=settings.webauthn_origin,
                require_user_verification=False,
            )
        except Exception as exc:  # noqa: BLE001 - resposta inválida vira 400
            raise WebAuthnError(f"Resposta de registro inválida: {exc}") from exc
        credential_id = _b64url(verified.credential_id)
        client.table("webauthn_credentials").upsert(
            {
                "user_id": user_id,
                "credential_id": credential_id,
                "public_key": _b64url(verified.credential_public_key),
                "counter": verified.sign_count,
                "transports": list(response.get("transports") or []),
                "device_name": device_name or "Aparelho",
            },
            on_conflict="credential_id",
        ).execute()
        return {"credential_id": credential_id, "registered": True}

    def begin_login(self, user_id: str) -> dict:
        lib = _load_lib()
        settings = _rp_config()
        client = require_supabase_client()
        creds = (
            client.table("webauthn_credentials")
            .select("credential_id, transports")
            .eq("user_id", user_id)
            .is_("revoked_at", "null")
            .execute()
        )
        if not creds.data:
            raise WebAuthnError("Nenhuma passkey registrada para este usuário.")
        options = lib["generate_authentication_options"](
            rp_id=settings.webauthn_rp_id,
            allow_credentials=[
                lib["PublicKeyCredentialDescriptor"](
                    id=lib["base64url_to_bytes"](c["credential_id"]),
                    transports=c.get("transports") or [],
                )
                for c in creds.data
            ],
            user_verification=lib["UserVerificationRequirement"].PREFERRED,
        )
        _store_challenge(client, user_id, _b64url(options.challenge), "authentication")
        return {
            "challenge": _b64url(options.challenge),
            "timeout": options.timeout,
            "rpId": options.rp_id,
            "allowCredentials": [
                {
                    "id": _b64url(c.id),
                    "type": c.type,
                    "transports": [t.value for t in (c.transports or [])],
                }
                for c in options.allow_credentials
            ],
            "userVerification": options.user_verification.value,
        }

    def complete_login(self, user_id: str, response: dict) -> dict:
        lib = _load_lib()
        settings = _rp_config()
        client = require_supabase_client()
        challenge = _consume_challenge(client, user_id, "authentication")
        raw_id = response.get("rawId") or response.get("id")
        cred = (
            client.table("webauthn_credentials")
            .select("*")
            .eq("credential_id", raw_id)
            .eq("user_id", user_id)
            .is_("revoked_at", "null")
            .single()
            .execute()
        )
        if not cred.data:
            raise WebAuthnError("Credencial desconhecida ou revogada.")
        try:
            verified = lib["verify_authentication_response"](
                credential=response,
                expected_challenge=lib["base64url_to_bytes"](challenge),
                expected_rp_id=settings.webauthn_rp_id,
                expected_origin=settings.webauthn_origin,
                credential_public_key=lib["base64url_to_bytes"](cred.data["public_key"]),
                credential_current_sign_count=int(cred.data["counter"] or 0),
                require_user_verification=False,
            )
        except Exception as exc:  # noqa: BLE001
            raise WebAuthnError(f"Resposta de login inválida: {exc}") from exc
        client.table("webauthn_credentials").update(
            {"counter": verified.new_sign_count, "last_used_at": datetime.now(timezone.utc).isoformat()}
        ).eq("credential_id", raw_id).execute()
        session_id = str(uuid4())
        verified_until = datetime.now(timezone.utc) + MFA_SESSION_TTL
        client.table("mfa_sessions").insert(
            {"session_id": session_id, "user_id": user_id, "verified_until": verified_until.isoformat()}
        ).execute()
        return {
            "user_id": user_id,
            "mfa_session_id": session_id,
            "verified_until": verified_until.isoformat(),
        }


def get_webauthn_service() -> WebAuthnService:
    return WebAuthnService()

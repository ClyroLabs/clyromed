"""
Clyro Med v3.0 — endpoints de autenticação (Etapa 3).

Montado em /api/v1/auth. O Supabase Auth é a fonte de verdade para
login/registro (o frontend usa o client Supabase); aqui a API só valida
o token e devolve o perfil canônico (tabela `users`).

Sem JWT_SECRET_KEY configurado, GET /me responde 503 — ver deps.py.

Etapa 5 (B5) — passkeys (WebAuthn) em /webauthn/*: registro e login
com segundo fator, desafios de uso único (5 min) nas tabelas da
Etapa 4 e sessão MFA registrada em `mfa_sessions` (8 h). Sem a
biblioteca `webauthn` ou sem WEBAUTHN_RP_ID/WEBAUTHN_ORIGIN, os
endpoints respondem 503 — nunca há fallback mock.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.core.supabase_client import get_supabase_client
from app.api.v1.endpoints.deps import get_current_user
from app.services.webauthn_service import (
    WebAuthnError,
    WebAuthnUnavailable,
    get_webauthn_service,
)

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    """Perfil do usuário autenticado (token + tabela `users`).

    O papel canônico vive na tabela `users`. Se a linha ainda não existir
    (cadastro incompleto — ver plano de schema unificado em ETAPA3.md),
    o papel vem do token (pode ser None).
    """
    client = get_supabase_client()
    profile = None
    if client is not None:
        try:
            res = client.table("users").select("*").eq("id", current_user["user_id"]).single().execute()
            profile = res.data
        except Exception as exc:  # noqa: BLE001 - sem linha de perfil, segue só com o token
            logger.warning(f"users select failed for /me: {exc}")
    return {
        "user_id": current_user["user_id"],
        "email": current_user.get("email"),
        "role": (profile or {}).get("role") or current_user.get("role"),
        "biometric_verified": (profile or {}).get("biometric_verified"),
        "profile": profile,
    }


# ─── Passkeys (WebAuthn) — Etapa 5, B5 ───────────────────────────

class WebAuthnBeginRegistration(BaseModel):
    display_name: str | None = None
    device_name: str | None = None


class WebAuthnCompleteRegistration(BaseModel):
    response: dict
    device_name: str | None = None


class WebAuthnBeginLogin(BaseModel):
    email: str


class WebAuthnCompleteLogin(BaseModel):
    email: str
    response: dict


def _user_id_by_email(email: str) -> str:
    """users.id por e-mail (login por passkey começa pelo e-mail)."""
    client = get_supabase_client()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase não configurado no servidor.",
        )
    try:
        res = client.table("users").select("id").eq("email", email).single().execute()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado."
        ) from exc
    return str((res.data or {})["id"])


def _webauthn_error(exc: WebAuthnError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.post("/webauthn/register/begin")
async def webauthn_register_begin(
    body: WebAuthnBeginRegistration,
    current_user: dict = Depends(get_current_user),
):
    """Inicia o registro de passkey (desafio de uso único, 5 min)."""
    service = get_webauthn_service()
    try:
        return service.begin_registration(
            current_user["user_id"],
            current_user.get("email") or "",
            body.display_name or "",
        )
    except WebAuthnUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc


@router.post("/webauthn/register/complete")
async def webauthn_register_complete(
    body: WebAuthnCompleteRegistration,
    current_user: dict = Depends(get_current_user),
):
    """Completa o registro e persiste a credencial."""
    service = get_webauthn_service()
    try:
        return service.complete_registration(
            current_user["user_id"], body.response, body.device_name or "Aparelho"
        )
    except WebAuthnUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except WebAuthnError as exc:
        raise _webauthn_error(exc) from exc


@router.post("/webauthn/login/begin")
async def webauthn_login_begin(body: WebAuthnBeginLogin):
    """Inicia o login por passkey (público; identifica o usuário
    pelo e-mail e devolve o desafio)."""
    user_id = _user_id_by_email(body.email)
    service = get_webauthn_service()
    try:
        return service.begin_login(user_id)
    except WebAuthnUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except WebAuthnError as exc:
        raise _webauthn_error(exc) from exc


@router.post("/webauthn/login/complete")
async def webauthn_login_complete(body: WebAuthnCompleteLogin):
    """Completa o login por passkey e registra a sessão MFA
    (mfa_sessions, verified_until = +8 h). Não emite JWT do
    Supabase — a sessão Supabase continua sendo criada pelo
    client de Auth; o mfa_session_id comprova o 2º fator."""
    user_id = _user_id_by_email(body.email)
    service = get_webauthn_service()
    try:
        return service.complete_login(user_id, body.response)
    except WebAuthnUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except WebAuthnError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)
        ) from exc

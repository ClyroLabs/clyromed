"""
Clyro Med v3.0 — dependências de autenticação da API (Etapa 3).

Valida JWTs emitidos pelo Supabase Auth (HS256) com o segredo JWT do
projeto. ATENÇÃO: `settings.jwt_secret_key` precisa ser o **JWT secret do
projeto Supabase** (painel Supabase → Settings → API → JWT Secret). Um
valor aleatório NÃO valida tokens do Supabase — ver ETAPA3.md
("Correção a SEGREDOS.md §5") e SEGREDOS.md.

Estado atual (Etapa 3): a autenticação é validada, mas o enforcement fino
de papéis (RBAC) ainda é mínimo — o papel vem do `user_metadata` do token
ou da tabela `users` (quando o client Supabase existe). O middleware de
autorização completo é das Etapas 4–5.
"""
import logging

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

from app.core.config import get_settings

logger = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)

JWT_PLACEHOLDER = "change-me-in-production"


def _jwt_secret_configured() -> bool:
    secret = get_settings().jwt_secret_key
    return bool(secret) and secret != JWT_PLACEHOLDER


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict:
    """Decodifica e valida o Bearer JWT. Retorna os claims como dict.

    Levanta 503 quando o segredo JWT não está configurado no servidor e
    401 quando o token está ausente, é inválido ou expirou.
    """
    if not _jwt_secret_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Autenticação JWT não configurada no servidor "
                "(JWT_SECRET_KEY). Ver ETAPA3.md."
            ),
        )
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de acesso ausente.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    settings = get_settings()
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"verify_aud": False},  # tokens Supabase usam aud "authenticated"
        )
    except JWTError as exc:
        logger.warning(f"JWT inválido: {exc}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido ou expirado.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token sem 'sub'.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    metadata = payload.get("user_metadata") or {}
    app_metadata = payload.get("app_metadata") or {}
    return {
        "user_id": user_id,
        "email": payload.get("email"),
        "role": metadata.get("role") or app_metadata.get("role"),
        "claims": payload,
    }


def require_self_or_admin(target_user_id: str, current_user: dict) -> None:
    """403 quando o chamador não é o próprio usuário nem ADMIN (Etapa 5).

    O papel ADMIN é lido do token; quando o token não traz papel, a
    conferência é feita na tabela `users` (best-effort, sem derrubar
    o acesso do próprio usuário).
    """
    if current_user.get("user_id") == target_user_id:
        return
    if current_user.get("role") == "ADMIN":
        return
    try:
        from app.core.supabase_client import get_supabase_client

        client = get_supabase_client()
        if client is not None:
            res = (
                client.table("users")
                .select("role")
                .eq("id", current_user.get("user_id"))
                .single()
                .execute()
            )
            if (res.data or {}).get("role") == "ADMIN":
                return
    except Exception:  # noqa: BLE001 - sem banco, vale só o token
        pass
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Acesso restrito ao próprio usuário ou a ADMIN.",
    )


def require_role(*roles: str):
    """Factory de dependência: exige um dos papéis informados (lido do token).

    Uso: `current_user: dict = Depends(require_role("DOCTOR", "ADMIN"))`.
    O papel canônico vive na tabela `users`; a leitura do token é o
    atalho do esqueleto — o enforcement server-side completo (Etapa 4)
    vai conferir o papel no banco.
    """

    def _check(current_user: dict = Depends(get_current_user)) -> dict:
        if current_user.get("role") not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acesso restrito a: {', '.join(roles)}.",
            )
        return current_user

    return _check

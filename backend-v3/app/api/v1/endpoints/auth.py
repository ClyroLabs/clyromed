"""
Clyro Med v3.0 — endpoints de autenticação (Etapa 3).

Montado em /api/v1/auth. O Supabase Auth é a fonte de verdade para
login/registro (o frontend usa o client Supabase); aqui a API só valida
o token e devolve o perfil canônico (tabela `users`).

Sem JWT_SECRET_KEY configurado, GET /me responde 503 — ver deps.py.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.supabase_client import get_supabase_client
from app.api.v1.endpoints.deps import get_current_user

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

"""
Clyro Med v3.0 — Supabase client helper (Etapa 3).

Acesso server-side ao projeto Supabase único. Retorna None quando o
projeto não está configurado (sem URL / sem chave), para que os endpoints
respondam 503 honestamente em vez de quebrar. Nunca levanta exceção em
tempo de importação.

Regra de chaves (ver ETAPA3.md e SEGREDOS.md):
- service_role (quando configurada): usada pelo servidor — contorna o RLS,
  por isso a API precisa fazer o enforcement de papéis por conta própria
  (ver app/api/v1/endpoints/deps.py).
- anon key: fallback; o RLS continua valendo.
- Nada aqui lê .env — as chaves vêm de Settings (variáveis de ambiente).
"""
import logging
from functools import lru_cache

from app.core.config import get_settings

logger = logging.getLogger(__name__)

try:
    from supabase import create_client
except ImportError:  # supabase-py não instalado
    create_client = None  # type: ignore[assignment]


@lru_cache
def get_supabase_client():
    """Retorna um client Supabase em cache (service role preferida) ou None."""
    if create_client is None:
        logger.warning("supabase-py não instalado; client Supabase indisponível.")
        return None
    settings = get_settings()
    if not settings.supabase_url:
        return None
    key = settings.supabase_service_role_key or settings.supabase_anon_key
    if not key:
        return None
    try:
        return create_client(settings.supabase_url, key)
    except Exception as exc:  # noqa: BLE001 - configuração inválida não pode derrubar o boot
        logger.error(f"Falha ao criar client Supabase: {exc}")
        return None


def is_supabase_configured() -> bool:
    """True quando há URL + alguma chave (service role ou anon)."""
    settings = get_settings()
    return bool(
        settings.supabase_url
        and (settings.supabase_service_role_key or settings.supabase_anon_key)
    )


def require_supabase_client():
    """Retorna o client Supabase ou levanta 503 quando não configurado.

    Usado pelos endpoints que precisam do banco. A mensagem diz
    exatamente o que falta (URL/chaves), sem expor valores.
    """
    from fastapi import HTTPException, status

    client = get_supabase_client()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Supabase não configurado no servidor "
                "(SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY ou "
                "SUPABASE_ANON_KEY). Ver backend-v3/.env.example e ETAPA3.md."
            ),
        )
    return client

"""
Clyro Med v3.0 — middleware de auditoria HTTP (Etapa 4, M1).

Registra cada requisição no `audit_log` (tabela do `supabase/schema.sql`):
método, caminho, status, duração, IP, user-agent e o `user_id` do JWT
quando presente. O IP vai na coluna `ip_address` da própria linha —
fora de qualquer hash chain: quando a trilha schema (S6) adicionar a
hash chain ao `audit_log`, o trigger precisa excluir `ip_address` do
cálculo do hash, no mesmo padrão do intelscandoc 0002
(`process_events.ip` preenchido por trigger, fora da hash chain).

Best-effort por desenho: sem Supabase configurado, sem a tabela ou com
qualquer falha de insert, só registra o aviso no log — a auditoria
nunca derruba nem atrasa a resposta ao cliente. Caminhos de
documentação (`/docs`, `/redoc`, `/openapi.json`) e o liveness do
healthcheck não são auditados, para não poluir o log.
"""
import logging
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger(__name__)

# Caminhos que não geram linha de auditoria (docs e liveness).
SKIP_PREFIXES = ("/docs", "/redoc", "/openapi.json")
SKIP_EXACT = {"/api/v1/health/live", "/api/v1/health/ready"}


def _client_ip(request) -> str | None:
    """IP de origem: primeiro hop de X-Forwarded-For, senão o peer direto."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    if request.client:
        return request.client.host
    return None


def _audit_user_id(request) -> str | None:
    """`sub` do Bearer JWT, lido SEM verificar a assinatura.

    Uso exclusivo para auditoria: a decisão de autenticação/autorização
    continua sendo do `deps.get_current_user` (JWT verificado). Um `sub`
    forjado aqui só poluiria uma linha de log, nunca autorizaria nada.
    """
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        return None
    token = auth[7:].strip()
    if token.count(".") != 2:
        return None
    try:
        from jose import jwt as _jwt
        claims = _jwt.get_unverified_claims(token)
        sub = claims.get("sub")
        return sub if isinstance(sub, str) and sub else None
    except Exception:  # noqa: BLE001 - token malformado não é erro de auditoria
        return None


class AuditMiddleware(BaseHTTPMiddleware):
    """Middleware de auditoria: grava uma linha em `audit_log` por requisição."""

    async def dispatch(self, request, call_next):
        request_id = str(uuid.uuid4())
        started = time.monotonic()
        response = await call_next(request)
        duration_ms = int((time.monotonic() - started) * 1000)
        response.headers["X-Request-Id"] = request_id

        path = request.url.path
        if path in SKIP_EXACT or any(path.startswith(prefix) for prefix in SKIP_PREFIXES):
            return response

        try:
            from app.core.supabase_client import get_supabase_client
            client = get_supabase_client()
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"audit: client Supabase indisponível ({exc}).")
            return response
        if client is None:
            return response
        try:
            client.table("audit_log").insert({
                "user_id": _audit_user_id(request),
                "action": "http_request",
                "resource": path,
                "resource_id": None,
                "ip_address": _client_ip(request),
                "user_agent": request.headers.get("user-agent"),
                "metadata": {
                    "request_id": request_id,
                    "method": request.method,
                    "status_code": response.status_code,
                    "duration_ms": duration_ms,
                },
            }).execute()
        except Exception as exc:  # noqa: BLE001 - auditoria nunca derruba a resposta
            logger.warning(f"audit: insert em audit_log falhou ({exc}).")
        return response

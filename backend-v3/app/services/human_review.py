"""
Clyro Med v3.0 — fila de revisão humana (Etapa 4, M4).

Operações sobre a tabela `human_reviews` criada na migração da Etapa 4
(trilha schema, S3) e sobre o RPC `escalate_overdue_auto()` adaptado do
intelscandoc 0008 (trilha schema, S6).

Tudo aqui é best-effort: sem Supabase configurado ou sem as tabelas/RPC
da Etapa 4 aplicados, registra o aviso no log e devolve None/0 — a
falta da fila nunca derruba o endpoint que a acionou. Quando a migração
da Etapa 4 estiver aplicada, as mesmas chamadas passam a persistir.

Colunas usadas no insert (confirmadas contra a migração da Etapa 4
`20261210_etapa4_governanca.sql`, trilha schema, S3):
`consultation_id` (adaptação clínica de `process_id` do intelscandoc),
`reason`, `detail`, `area`, `status`, `created_by` e `patient_uuid`
(FK para `patients.patient_uuid`). O valor de `patient_uuid` é o
`users.id` do paciente: `handle_new_user()` cria a linha em `patients`
com `patient_uuid = NEW.id`, então o `user_id` do payload já é o
`patient_uuid`. `due_at` e `tenant_id` ficam com o default do banco.
"""
import logging
from typing import Optional

logger = logging.getLogger(__name__)


def open_review(
    *,
    area: str,
    reason: str,
    detail: Optional[str] = None,
    consultation_id: Optional[str] = None,
    patient_uuid: Optional[str] = None,
    created_by: Optional[str] = None,
) -> Optional[dict]:
    """Abre uma revisão humana. Devolve a linha criada ou None se não persistiu."""
    try:
        from app.core.supabase_client import get_supabase_client
        client = get_supabase_client()
    except Exception as exc:  # noqa: BLE001
        logger.warning(f"human_review: client Supabase indisponível ({exc}).")
        return None
    if client is None:
        logger.warning("human_review: Supabase não configurado; revisão não persistida.")
        return None
    row: dict = {"area": area, "reason": reason, "detail": detail, "status": "aberta"}
    if consultation_id:
        row["consultation_id"] = consultation_id
    if patient_uuid:
        row["patient_uuid"] = patient_uuid
    if created_by:
        row["created_by"] = created_by
    try:
        res = client.table("human_reviews").insert(row).execute()
        data = res.data or [None]
        logger.info(f"human_review: revisão aberta reason={reason} area={area}.")
        return data[0]
    except Exception as exc:  # noqa: BLE001 - tabela pode não existir até a Etapa 4 ser aplicada
        logger.warning(f"human_review: insert em human_reviews falhou ({exc}).")
        return None


def resolve_reviews_for_consultation(consultation_id: str, *, resolved_by: Optional[str] = None) -> int:
    """Resolve as revisões abertas de uma consulta (mudança de status).

    Espelha o comportamento do trigger intelscandoc 0008: quando o
    processo muda de status, as revisões abertas são resolvidas.
    Devolve quantas foram resolvidas (0 quando nada persistiu).
    """
    try:
        from app.core.supabase_client import get_supabase_client
        client = get_supabase_client()
    except Exception as exc:  # noqa: BLE001
        logger.warning(f"human_review: client Supabase indisponível ({exc}).")
        return 0
    if client is None:
        return 0
    try:
        res = (
            client.table("human_reviews")
            .update({"status": "resolvida"})
            .eq("consultation_id", consultation_id)
            .eq("status", "aberta")
            .execute()
        )
        count = len(res.data or [])
        if count:
            logger.info(f"human_review: {count} revisão(ões) resolvida(s) da consulta {consultation_id}.")
        return count
    except Exception as exc:  # noqa: BLE001 - tabela pode não existir até a Etapa 4 ser aplicada
        logger.warning(f"human_review: resolve de human_reviews falhou ({exc}).")
        return 0


def escalate_overdue() -> int:
    """Dispara o RPC `escalate_overdue_auto()` (trilha `auto` vencida → humano).

    Devolve a quantidade escalada (0 quando o RPC não existe ou falhou).
    Sem scheduler nesta etapa: o acionamento é manual, pelo endpoint
    POST /api/v1/diagnostics/reviews/escalate (ADMIN).
    """
    try:
        from app.core.supabase_client import get_supabase_client
        client = get_supabase_client()
    except Exception as exc:  # noqa: BLE001
        logger.warning(f"human_review: client Supabase indisponível ({exc}).")
        return 0
    if client is None:
        return 0
    try:
        res = client.rpc("escalate_overdue_auto").execute()
        count = res.data if isinstance(res.data, int) else 0
        logger.info(f"human_review: escalate_overdue_auto escalou {count} item(ns).")
        return count
    except Exception as exc:  # noqa: BLE001 - RPC pode não existir até a Etapa 4 ser aplicada
        logger.warning(f"human_review: RPC escalate_overdue_auto falhou ({exc}).")
        return 0

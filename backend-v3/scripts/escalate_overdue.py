"""
Escalonamento automático de revisões vencidas (Etapa 5, A8).

Chama o RPC `escalate_overdue_auto()` (migração da Etapa 4) e
registra o disparo em `audit_log` (action =
"escalate_overdue_auto", resource = "human_reviews").

DECISÃO DE AGENDAMENTO (A8): Cron Job do host (Render — ver
render.yaml na raiz do repositório: `escalate-overdue`, diário às
08:00 UTC). NÃO há scheduler dentro do processo da API: um scheduler
embutido duplicaria disparos a cada réplica/restart e morreria com o
processo. O endpoint manual POST /diagnostics/reviews/escalate
(ADMIN) continua existindo para disparo sob demanda.

Uso: `python backend-v3/scripts/escalate_overdue.py`
Variáveis de ambiente (provisionadas no host — nunca ler .env aqui):
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
Sem elas, o script sai com código 2 e mensagem clara. Sem o RPC
(Etapa 4 não aplicada), sai com código 3.
"""
import os
import sys

SUPABASE_URL = os.environ.get("SUPABASE_URL", "")
SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")


def main() -> int:
    if not SUPABASE_URL or not SERVICE_KEY:
        print(
            "escalate_overdue: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY "
            "são obrigatórias (variáveis do host).",
            file=sys.stderr,
        )
        return 2
    try:
        from supabase import create_client
    except ImportError:
        print("escalate_overdue: supabase-py não instalado.", file=sys.stderr)
        return 2
    client = create_client(SUPABASE_URL, SERVICE_KEY)
    try:
        res = client.rpc("escalate_overdue_auto").execute()
    except Exception as exc:  # noqa: BLE001
        print(f"escalate_overdue: RPC falhou ({exc}).", file=sys.stderr)
        return 3
    count = res.data if isinstance(res.data, int) else 0
    # Registro do disparo em audit_log (o RPC já registra as revisões
    # escaladas; aqui fica o registro do próprio disparo agendado).
    try:
        client.table("audit_log").insert(
            {
                "user_id": None,
                "action": "escalate_overdue_auto",
                "resource": "human_reviews",
                "resource_id": None,
                "metadata": {"escalated": count, "trigger": "cron"},
            }
        ).execute()
    except Exception as exc:  # noqa: BLE001
        print(f"escalate_overdue: audit_log falhou ({exc}).", file=sys.stderr)
    print(f"escalate_overdue: {count} revisão(ões) escalada(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

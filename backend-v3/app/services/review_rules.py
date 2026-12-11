"""
Clyro Med v3.0 — regras puras de SLA e envio para revisão humana (Etapa 4).

Porte em Python de `intelscandoc/src/lib/review-rules.ts`, adaptado ao
domínio clínico. Sem I/O: só regras. O espelho no banco é a função
`escalate_overdue_auto()` e o trigger de prazo da migração da Etapa 4
(trilha schema, S3/S6) — as duas fontes precisam continuar iguais.

Adaptação de áreas (o intelscandoc usa tecnico/juridico/fiscal/atendimento):
a Clyro Med usa `clinico` (revisão de conteúdo clínico e de tarja/PII),
`atendimento` (reclamação, pedido de humano) e `juridico` (tema sensível
jurídico). Não há área fiscal no domínio clínico.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.services.guardrails import ABSTAIN_BELOW

#: Áreas de revisão humana na Clyro Med. Subconjunto válido no CHECK
#: de `area` de `human_reviews`/`chat_threads` na migração da Etapa 4
#: (o banco aceita ainda 'tecnico', área de suporte nunca produzida
#: por estas regras); 'juridico' é servido por admin/revisor no
#: `can_serve_area` do banco.
CLINICAL_AREAS = ("clinico", "atendimento", "juridico")

#: Prazo da trilha automática antes de escalar para humano.
AUTO_SLA_MINUTES = 30
#: Prazo da trilha humana.
HUMAN_SLA_DAYS = 3
#: Máximo de respostas do assistente sem resolução antes do hand-off.
CHAT_MAX_UNRESOLVED = 3

REVIEW_REASON_LABEL: dict[str, str] = {
    "baixa_confianca": "IA sem confiança suficiente",
    "inconsistencia_grave": "Inconsistência grave encontrada",
    "documento_pendente": "Documento obrigatório faltando ou divergente",
    "tarja_falhou": "Dados pessoais não puderam ser protegidos",
    "prazo_ia_excedido": "Trilha automática passou de 30 minutos",
    "cliente_pediu": "Cliente pediu atendimento humano",
    "tentativas_esgotadas": "Assistente não resolveu após 3 tentativas",
    "tema_sensivel": "Tema sensível (jurídico, recurso ou reclamação)",
}


def sla_for(track: str, from_dt: Optional[datetime] = None) -> datetime:
    """Prazo da trilha (`auto` = 30 min, `humano` = 3 dias) a partir de `from_dt`."""
    base = from_dt or datetime.now(timezone.utc)
    delta = timedelta(minutes=AUTO_SLA_MINUTES) if track == "auto" else timedelta(days=HUMAN_SLA_DAYS)
    return base + delta


def should_send_to_human(outcome: dict) -> dict:
    """Decide se um resultado de IA vai para revisão humana, e por quê.

    `outcome`: {"confidence": float|None, "redaction_ok": bool,
    "issues": [{"severity": "alerta"|"erro", "message": str}],
    "missing_required": int, "rejected_quality": bool}.
    Devolve {"send": bool, "reason": str|None}.
    """
    if not outcome.get("redaction_ok", True):
        return {"send": True, "reason": "tarja_falhou"}
    confidence = outcome.get("confidence")
    if confidence is None or confidence < ABSTAIN_BELOW:
        return {"send": True, "reason": "baixa_confianca"}
    if (outcome.get("missing_required") or 0) > 0 or outcome.get("rejected_quality"):
        return {"send": True, "reason": "documento_pendente"}
    if any(issue.get("severity") == "erro" for issue in outcome.get("issues") or []):
        return {"send": True, "reason": "inconsistencia_grave"}
    return {"send": False, "reason": None}


_SENSITIVE_PATTERNS = [
    (r"\b(advogad|process(o|ar) judicial|a[cç][aã]o judicial|liminar|mandado|recurso|impugna|jur[ií]dic|procon|danos? mora)", "juridico"),
    (r"\b(reclama[cç]|den[uú]ncia|ouvidoria|insatisfeit|absurdo|descaso)", "atendimento"),
]
_ASK_HUMAN = (
    r"\b(atendente|humano|pessoa real|falar com (algu[eé]m|uma pessoa)|"
    r"atendimento humano|operador|human agent|talk to (a )?(human|person))\b"
)


def _sensitive_area(text: str) -> Optional[str]:
    import re as _re
    for pattern, area in _SENSITIVE_PATTERNS:
        if _re.search(pattern, text, _re.I):
            return area
    return None


def detect_chat_escalation(text: str) -> Optional[dict]:
    """Detecta pedido de humano ou tema sensível no chat.

    Devolve {"reason": "cliente_pediu"|"tema_sensivel", "area": str} ou None.
    """
    import re as _re
    if _re.search(_ASK_HUMAN, text, _re.I):
        return {"reason": "cliente_pediu", "area": _sensitive_area(text) or "atendimento"}
    area = _sensitive_area(text)
    return {"reason": "tema_sensivel", "area": area} if area else None


def should_handoff_after_reply(
    *, confidence: float, model_escalate: bool, unresolved_count: int
) -> Optional[str]:
    """Hand-off após uma resposta da IA: motivo ou None."""
    if model_escalate:
        return "tema_sensivel"
    if confidence < ABSTAIN_BELOW:
        return "baixa_confianca"
    if unresolved_count >= CHAT_MAX_UNRESOLVED:
        return "tentativas_esgotadas"
    return None


def pick_area(reason: str, hint: Optional[str] = None) -> str:
    """Área da revisão a partir do motivo (ou da dica, quando houver)."""
    if hint:
        return hint
    if reason in ("tarja_falhou", "baixa_confianca", "documento_pendente",
                  "inconsistencia_grave", "prazo_ia_excedido"):
        return "clinico"
    return "atendimento"


def can_serve_area(role: Optional[str], area: str) -> bool:
    """Espelho em Python da regra de área da matriz RLS (§5.3).

    ADMIN serve todas as áreas; DOCTOR serve só `clinico`; demais papéis
    não resolvem revisões. A autoridade final é a política RLS no banco —
    esta função só evita uma ida ao banco quando a resposta já é "não".
    """
    if role == "ADMIN":
        return True
    if role == "DOCTOR":
        return area == "clinico"
    return False

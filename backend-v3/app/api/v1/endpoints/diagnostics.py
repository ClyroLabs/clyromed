"""
Clyro Med v3.0 — endpoints de diagnóstico preditivo (Etapa 5, A5/A7/A8).

Montado em /api/v1/diagnostics. Liga o PredictiveService (modelo
determinístico por regras — NÃO é XGBoost; ver predictive_service) e
o grafo clínico LangGraph.

- POST /predict: scores determinísticos por especialidade + persistência
  em model_predictions (best-effort). Sem "mock": true.
- POST /report: relatório completo (regras + interpretação Gemini com
  guardrails e abstenção por confiança) persistido em
  predictive_reports + model_predictions. Abstenção ou DLP abre revisão
  humana (Etapa 4, M4).
- POST /workflow/run: grafo clínico; aceita `vital_signs` medidos
  (wearable/manual) — sem eles, os vitais são a simulação explícita
  de rPPG (source "rPPG_SIMULADO", nunca medição real).
- POST /reviews/escalate (ADMIN): disparo manual do
  escalate_overdue_auto. O agendamento automático é um Cron Job do
  host (Render — ver backend-v3/scripts/escalate_overdue.py e
  render.yaml); NÃO há scheduler dentro do processo da API (A8).
- PATCH /reviews/{id}/resolve (DOCTOR/ADMIN da área): como na Etapa 4.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.agents.clinical_graph.supervisor_node import run_clinical_workflow
from app.api.v1.endpoints.deps import get_current_user, require_role
from app.core.config import get_settings
from app.core.supabase_client import require_supabase_client
from app.services.human_review import escalate_overdue, open_review
from app.services.predictive_service import get_predictive_service
from app.services.review_rules import can_serve_area, pick_area

logger = logging.getLogger(__name__)
router = APIRouter()


class PredictRequest(BaseModel):
    user_id: str
    symptoms: str = ""
    biomarkers: list[dict] = Field(default_factory=list)
    checkin_data: dict = Field(default_factory=dict)


class ReportRequest(BaseModel):
    user_id: str
    symptoms: str = ""


class WorkflowRequest(BaseModel):
    patient_id: str
    session_id: str
    vital_signs: dict | None = Field(default=None, description="Vitais medidos (wearable/manual). Sem eles, usa a simulação explícita de rPPG.")


def _require_self_or_admin(target_user_id: str, current_user: dict) -> None:
    if target_user_id != current_user.get("user_id") and current_user.get("role") != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Predição só para o próprio usuário ou ADMIN.",
        )


@router.post("/predict")
async def predict_risk(
    payload: PredictRequest,
    service=Depends(get_predictive_service),
    current_user: dict = Depends(get_current_user),
):
    """Predição de risco por especialidade — modelo determinístico por regras.

    `model_kind: "deterministic_rules"` — não é XGBoost treinado. A
    mesma entrada sempre produz a mesma saída; as contribuições são as
    usadas no cálculo, não valores aleatórios.
    """
    _require_self_or_admin(payload.user_id, current_user)
    features = await service.extract_features(payload.symptoms, payload.biomarkers, payload.checkin_data)
    risk_data = await service.predict_risk(features)
    # Persistência em model_predictions (best-effort).
    await service.persist_prediction(payload.user_id, risk_data)
    return {
        "user_id": payload.user_id,
        "model_version": service.model_version,
        "model_kind": "deterministic_rules",
        "scores": risk_data["scores"],
        "overall_risk": risk_data["overall_risk"],
        "shap": risk_data["shap"],
        "note": "Modelo determinístico por regras (Etapa 5, A5) — não é XGBoost treinado nem diagnóstico clínico validado.",
    }


@router.post("/report")
async def generate_report(
    payload: ReportRequest,
    service=Depends(get_predictive_service),
    current_user: dict = Depends(get_current_user),
):
    """Relatório clínico: predição (regras) + interpretação Gemini.

    `gemini_configured` diz se a interpretação veio do Gemini real ou
    da interpretação determinística por regras (sem GEMINI_API_KEY).
    """
    _require_self_or_admin(payload.user_id, current_user)
    features = await service.extract_features(payload.symptoms, [], {})
    risk_data = await service.predict_risk(features)
    report = await service.generate_clinical_report(payload.user_id, payload.symptoms, risk_data)
    saved = await service.persist_report(report)
    report["predictive_report_id"] = saved.get("id") if saved else None
    report["gemini_configured"] = bool(get_settings().gemini_api_key)
    # Etapa 4 (M4): abstenção ou DLP abre revisão humana (best-effort).
    flags = report.get("guard_flags", [])
    dlp_hit = any(flag.startswith("dlp:") for flag in flags)
    if report.get("abstained") or dlp_hit:
        reason = "baixa_confianca" if report.get("abstained") else "tarja_falhou"
        review = open_review(
            area=pick_area(reason),
            reason=reason,
            detail=(
                f"Relatório preditivo de {payload.user_id} com "
                f"flags {','.join(flags) or '-'}; "
                f"ai_runs correlation_id={report.get('guard_correlation_id')}."
            ),
            patient_uuid=payload.user_id,
            created_by=current_user.get("user_id"),
        )
        report["human_review_id"] = review.get("id") if review else None
    return report


class ReviewResolveRequest(BaseModel):
    note: str | None = None


@router.patch("/reviews/{review_id}/resolve")
async def resolve_review(
    review_id: str,
    payload: ReviewResolveRequest,
    current_user: dict = Depends(require_role("DOCTOR", "ADMIN")),
):
    """Resolve uma revisão humana — só quem serve a área dela (matriz RLS §5.3).

    A autoridade final é a política RLS no banco; o backend confere a
    área antes, para responder 403 sem depender do erro do banco.
    """
    client = require_supabase_client()
    try:
        res = client.table("human_reviews").select("id,area,status").eq("id", review_id).single().execute()
    except Exception as exc:  # noqa: BLE001
        logger.error(f"human_reviews select failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao ler revisão no Supabase.") from exc
    if not res.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Revisão não encontrada.")
    review = res.data
    if not can_serve_area(current_user.get("role"), review.get("area", "")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Revisões da área {review.get('area')} não são atendidas pelo papel {current_user.get('role')}.",
        )
    if review.get("status") == "resolvida":
        return {"review": review, "note": "Revisão já estava resolvida."}
    try:
        updated = (
            client.table("human_reviews")
            .update({"status": "resolvida"})
            .eq("id", review_id)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001
        logger.error(f"human_reviews update failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao resolver revisão no Supabase.") from exc
    return {"review": (updated.data or [review])[0]}


@router.post("/reviews/escalate")
async def escalate_reviews(
    current_user: dict = Depends(require_role("ADMIN")),
):
    """Dispara manualmente o `escalate_overdue_auto()` (trilha `auto` vencida → humano).

    Agendamento automático (Etapa 5, A8): Cron Job do host (Render —
    ver render.yaml e backend-v3/scripts/escalate_overdue.py), que
    chama o mesmo RPC e registra em audit_log a cada disparo. Não há
    scheduler dentro do processo da API.
    """
    count = escalate_overdue()
    return {"escalated": count}


@router.post("/workflow/run")
async def run_workflow(
    payload: WorkflowRequest,
    current_user: dict = Depends(get_current_user),
):
    """Executa o grafo clínico LangGraph (multimodal → reasoning → critic).

    O grafo em si é REAL (LangGraph compilado). Com `vital_signs`
    informados, usa os vitais medidos; sem eles, usa a simulação
    explícita de rPPG (`vitals_source: "rPPG_SIMULADO"`). O reasoning
    usa Gemini quando configurado, com fallback por regras. O
    resultado NÃO é diagnóstico.
    """
    _require_self_or_admin(payload.patient_id, current_user)
    final_state = await run_clinical_workflow(
        payload.patient_id, payload.session_id, vital_signs=payload.vital_signs
    )
    vitals = final_state.get("vital_signs") or {}
    simulated = vitals.get("source") == "rPPG_SIMULADO"
    return {
        "patient_id": final_state.get("patient_id"),
        "session_id": final_state.get("session_id"),
        "vital_signs": vitals,
        "vitals_source": vitals.get("source"),
        "risk_score": final_state.get("risk_score"),
        "clinical_rationale": final_state.get("clinical_rationale"),
        "recommended_interventions": final_state.get("recommended_interventions"),
        "is_safe": final_state.get("is_safe"),
        "critic_feedback": final_state.get("critic_feedback"),
        "guard_flags": final_state.get("guard_flags", []),
        "abstained": final_state.get("abstained", False),
        "note": (
            "Vitais SIMULADOS (rPPG_SIMULADO) — não são medição real. Envie vital_signs medidos para usar dados reais."
            if simulated
            else "Vitais medidos informados pelo chamador."
        ),
    }

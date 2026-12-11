"""
Clyro Med v3.0 — endpoints de diagnóstico preditivo (Etapa 3).

Montado em /api/v1/diagnostics. Liga o PredictiveService e o grafo
clínico LangGraph.

HONESTIDADE SOBRE MOCK: os scores do XGBoost são aleatórios
(PredictiveService.extract_features/predict_risk — sem modelo treinado)
e os vitais do workflow vêm do MockRPPGEngine. A interpretação por
Gemini é REAL quando GEMINI_API_KEY está configurada (e simulada quando
não está). Toda resposta carrega "mock": true enquanto os números
forem simulados. Nada aqui é diagnóstico clínico validado.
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


@router.post("/predict")
async def predict_risk(
    payload: PredictRequest,
    service=Depends(get_predictive_service),
    current_user: dict = Depends(get_current_user),
):
    """Predição de risco por especialidade — MOCK (scores aleatórios).

    Pipeline real (features → XGBoost → SHAP) não existe: não há modelo
    treinado nem `xgboost` no requirements.txt. O endpoint existe para
    o frontend testar o contrato; os números NÃO têm valor clínico.
    """
    features = await service.extract_features(payload.symptoms, payload.biomarkers, payload.checkin_data)
    risk_data = await service.predict_risk(features)
    return {
        "user_id": payload.user_id,
        "model_version": service.model_version,
        "scores": risk_data["scores"],
        "overall_risk": risk_data["overall_risk"],
        "shap": risk_data["shap"],
        "mock": True,
        "note": "Scores simulados — sem modelo XGBoost treinado (Etapa 5).",
    }


@router.post("/report")
async def generate_report(
    payload: ReportRequest,
    service=Depends(get_predictive_service),
    current_user: dict = Depends(get_current_user),
):
    """Relatório clínico: predição (mock) + interpretação Gemini.

    `gemini_configured` diz se a interpretação veio do Gemini real ou
    da resposta simulada do serviço (sem GEMINI_API_KEY).
    """
    features = await service.extract_features(payload.symptoms, [], {})
    risk_data = await service.predict_risk(features)
    report = await service.generate_clinical_report(payload.user_id, payload.symptoms, risk_data)
    report["mock"] = True
    report["gemini_configured"] = bool(get_settings().gemini_api_key)
    report["note"] = "Scores simulados; interpretação Gemini real somente com GEMINI_API_KEY."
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
            # patient_uuid = users.id do paciente (handle_new_user cria
            # patients.patient_uuid = NEW.id); é o FK de human_reviews.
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

    Sem scheduler nesta etapa; o acionamento é manual (ADMIN) até a
    Etapa 5 decidir o agendamento.
    """
    count = escalate_overdue()
    return {"escalated": count}


@router.post("/workflow/run")
async def run_workflow(
    payload: WorkflowRequest,
    current_user: dict = Depends(get_current_user),
):
    """Executa o grafo clínico LangGraph (multimodal → reasoning → critic).

    O grafo em si é REAL (LangGraph compilado); os vitais de entrada são
    MOCK (MockRPPGEngine) e o reasoning usa Gemini quando configurado,
    com fallback por regras. O resultado NÃO é diagnóstico.
    """
    final_state = await run_clinical_workflow(payload.patient_id, payload.session_id)
    return {
        "patient_id": final_state.get("patient_id"),
        "session_id": final_state.get("session_id"),
        "vital_signs": final_state.get("vital_signs"),
        "risk_score": final_state.get("risk_score"),
        "clinical_rationale": final_state.get("clinical_rationale"),
        "recommended_interventions": final_state.get("recommended_interventions"),
        "is_safe": final_state.get("is_safe"),
        "critic_feedback": final_state.get("critic_feedback"),
        "guard_flags": final_state.get("guard_flags", []),
        "abstained": final_state.get("abstained", False),
        "mock": True,
        "note": "Vitais simulados (MockRPPGEngine). Resultado consultivo, nunca diagnóstico.",
    }

"""
Clyro Med v3.0 — proxy de IA no backend (Etapa 5, A7).

Montado em /api/v1/ai. TODAS as chamadas ao Gemini passam por aqui,
autenticadas por JWT (deps.get_current_user) e guardadas pela cadeia
de guardrails (run_guarded_json — rate limit, injeção, PII, DLP,
telemetria em ai_runs). Nenhuma chave do Gemini vai para o navegador:
o Angular (gemini.service.ts) e o frontend (lib/api/diagnostics.ts)
chamam estas rotas com o JWT da sessão.

- POST /ai/triage: {symptoms} → {specialty_key, specialtyKey,
  confidence, abstained, guard_flags}. Sem Gemini: 503.
- POST /ai/analyze-document: multipart {file} → {markers,
  confidence, abstained, guard_flags}. Sem Gemini: 503.
- POST /ai/analyze: {prompt} → análise clínica consultiva
  {rationale, interventions, confidence, abstained, guard_flags}.
  Sem Gemini: 503 (o reasoning_node cai no fallback por regras).

AiGuardError vira o status HTTP da cadeia (429 rate limit, 422
injeção/esquema, 502 falha do provedor, 503 sem Gemini).
"""
import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app.api.v1.endpoints.deps import get_current_user
from app.services.gemini_service import get_gemini_service
from app.services.guardrails import AiGuardError

logger = logging.getLogger(__name__)
router = APIRouter()

MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
ALLOWED_DOCUMENT_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}


class TriageRequest(BaseModel):
    symptoms: str = Field(..., min_length=1, max_length=4000)


class AnalyzeRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=8000)


def _guard_error(exc: AiGuardError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.message)


@router.post("/triage")
async def triage(
    payload: TriageRequest,
    gemini=Depends(get_gemini_service),
    current_user: dict = Depends(get_current_user),
):
    """Triagem de sintomas → chave da especialidade (via Gemini)."""
    try:
        result = await gemini.triage_symptoms(payload.symptoms, user_id=current_user["user_id"])
    except AiGuardError as exc:
        raise _guard_error(exc) from exc
    return {
        "specialty_key": result["specialty_key"],
        "specialtyKey": result["specialty_key"],
        "confidence": result.get("confidence"),
        "abstained": result.get("abstained", False),
        "guard_flags": result.get("guard_flags", []),
    }


@router.post("/analyze-document")
async def analyze_document(
    file: UploadFile = File(...),
    gemini=Depends(get_gemini_service),
    current_user: dict = Depends(get_current_user),
):
    """Extrai marcadores de um exame (imagem/PDF) via Gemini multimodal."""
    if (file.content_type or "") not in ALLOWED_DOCUMENT_TYPES:
        raise HTTPException(
            status_code=422,
            detail=f"Tipo de arquivo não permitido: {file.content_type}. "
            "Use JPEG, PNG, WebP ou PDF.",
        )
    image_bytes = await file.read()
    if len(image_bytes) > MAX_DOCUMENT_BYTES:
        raise HTTPException(status_code=422, detail="Arquivo excede o limite de 10 MB.")
    if not image_bytes:
        raise HTTPException(status_code=422, detail="Arquivo vazio.")
    try:
        result = await gemini.analyze_document(
            image_bytes, file.content_type or "image/jpeg",
            user_id=current_user["user_id"],
        )
    except AiGuardError as exc:
        raise _guard_error(exc) from exc
    return {
        "markers": result.get("markers", []),
        "confidence": result.get("confidence"),
        "abstained": result.get("abstained", False),
        "guard_flags": result.get("guard_flags", []),
    }


@router.post("/analyze")
async def analyze(
    payload: AnalyzeRequest,
    gemini=Depends(get_gemini_service),
    current_user: dict = Depends(get_current_user),
):
    """Análise clínica consultiva livre (nunca diagnóstico)."""
    try:
        result = await gemini.analyze_symptoms(payload.prompt, user_id=current_user["user_id"])
    except AiGuardError as exc:
        raise _guard_error(exc) from exc
    return {
        "rationale": result.get("rationale", ""),
        "interventions": result.get("interventions", []),
        "confidence": result.get("confidence"),
        "abstained": result.get("abstained", False),
        "guard_flags": result.get("guard_flags", []),
    }

import logging
import json
from typing import Any, Optional

from fastapi import Depends
import google.generativeai as genai

from app.core.config import Settings, get_settings
from app.services.guardrails import (
    AiGuardError,
    detect_prompt_injection,
    run_guarded_json,
)

logger = logging.getLogger(__name__)

class GeminiService:
    def __init__(self, settings: Settings):
        self.settings = settings
        if self.settings.gemini_api_key:
            genai.configure(api_key=self.settings.gemini_api_key)
            self.model = genai.GenerativeModel('gemini-1.5-pro')
            self.flash_model = genai.GenerativeModel('gemini-1.5-flash')
        else:
            logger.warning("GEMINI_API_KEY not configured. Using mocked responses.")
            self.model = None

    async def analyze_symptoms(self, prompt: str, user_id: Optional[str] = None) -> dict[str, Any]:
        """
        Envia um prompt clínico livre ao Gemini e devolve a análise como
        {"rationale": str, "interventions": list[str]}.

        Criado na Etapa 3: o reasoning_node do clinical_graph chamava
        `gemini.analyze_symptoms(...)` sem importar `gemini` e sem o
        método existir — o nó sempre caía no fallback por regras.
        Sem GEMINI_API_KEY configurada, devolve resposta simulada (mock).
        A resposta NÃO é diagnóstico: é consultiva e passa pelo critic.

        Etapa 4 (M3): a chamada passa pela cadeia de guardrails
        (`run_guarded_json` — rate limit, injeção, PII, DLP, telemetria
        em `ai_runs`). O resultado carrega `guard_flags` e `abstained`;
        com `abstained=True` o chamador deve abrir revisão humana.
        """
        # Sem modelo, a resposta é simulada — mas a injeção continua bloqueada.
        verdict = detect_prompt_injection(prompt)
        if verdict.blocked:
            logger.warning(f"Gemini analyze_symptoms bloqueado: {verdict.reason}.")
            return {
                "rationale": "Conteúdo bloqueado pela proteção contra manipulação da IA.",
                "interventions": ["Encaminhe para análise humana."],
                "guard_flags": [verdict.reason or "padrao_injecao"],
                "abstained": False,
            }
        if not self.model:
            return {
                "rationale": "Análise clínica (simulada) — GEMINI_API_KEY não configurada.",
                "interventions": [
                    "Monitoramento contínuo.",
                    "Agende uma avaliação médica.",
                ],
                "guard_flags": [],
                "abstained": False,
            }
        try:
            guarded = await run_guarded_json(
                operation="reasoning.analyze_symptoms",
                prompt=prompt,
                call_model=lambda masked_prompt: self.model.generate_content(masked_prompt).text,
                required_keys=["clinical_rationale", "recommended_interventions"],
                user_id=user_id,
            )
        except AiGuardError as exc:
            logger.warning(f"Gemini analyze_symptoms guardrail ({exc.status}): {exc.message}")
            return {
                "rationale": "Não foi possível gerar a análise no momento.",
                "interventions": ["Consulte um médico para avaliação detalhada."],
                "guard_flags": exc.flags,
                "abstained": False,
            }
        return {
            "rationale": guarded.data.get("clinical_rationale", ""),
            "interventions": guarded.data.get("recommended_interventions", []),
            "guard_flags": guarded.flags,
            "abstained": guarded.abstained,
        }

    async def interpret_risk(
        self, risk_data: dict, user_id: Optional[str] = None
    ) -> tuple[str, list[str], dict]:
        """
        Takes numerical risk scores and SHAP factors and uses Gemini to
        generate a human-readable clinical summary and recommendations.

        Etapa 4 (M3): mesma cadeia de guardrails de `analyze_symptoms`.
        Devolve (summary, recommendations, guard_info) — `guard_info`
        tem `flags`, `abstained` e `correlation_id` da linha em `ai_runs`.
        """
        if not self.model:
            return "Análise clínica (simulada) aponta risco moderado para as especialidades listadas.", [
                "Agende uma consulta preventiva.",
                "Mantenha um diário de sintomas."
            ], {"flags": [], "abstained": False, "correlation_id": None}

        prompt = f"""
        Você é um assistente médico especialista de IA da Clyro Med (Powered by Gemini).
        Você analisa os dados preditivos de algoritmos de Machine Learning (XGBoost) e fornece
        uma interpretação amigável e educativa.

        ATENÇÃO: Inclua um tom profissional, acolhedor e deixe claro que isso NÃO é um diagnóstico definitivo,
        mas uma sugestão educativa.

        DADOS RECEBIDOS:
        Sintomas Relatados: {risk_data['symptoms']}
        Score Geral de Risco (0-100): {risk_data['overall_risk']}
        Scores por Especialidade: {json.dumps(risk_data['risk_scores'])}
        Fatores de Maior Impacto (SHAP): {json.dumps(risk_data['shap_factors'])}

        TAREFA:
        Retorne um objeto JSON estrito com as seguintes chaves:
        - "summary": Uma string contendo um parágrafo resumindo o quadro clínico e os principais fatores que aumentaram o risco.
        - "recommendations": Uma lista de strings com 3 a 5 ações práticas para o paciente realizar (ex: procurar um especialista X, melhorar Y).

        Não inclua markdown fora do JSON. Apenas o JSON puro.
        """

        try:
            guarded = await run_guarded_json(
                operation="predictive.interpret_risk",
                prompt=prompt,
                call_model=lambda masked_prompt: self.model.generate_content(masked_prompt).text,
                required_keys=["summary", "recommendations"],
                user_id=user_id,
            )
        except AiGuardError as exc:
            logger.warning(f"Gemini interpret_risk guardrail ({exc.status}): {exc.message}")
            return "Não foi possível gerar a interpretação no momento.", [
                "Consulte um médico para avaliação detalhada.",
            ], {"flags": exc.flags, "abstained": False, "correlation_id": None}
        return (
            guarded.data.get("summary", ""),
            guarded.data.get("recommendations", []),
            {"flags": guarded.flags, "abstained": guarded.abstained,
             "correlation_id": guarded.correlation_id},
        )

def get_gemini_service(settings: Settings = Depends(get_settings)) -> GeminiService:
    return GeminiService(settings)

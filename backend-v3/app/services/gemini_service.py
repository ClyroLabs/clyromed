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
            logger.warning("GEMINI_API_KEY não configurada no servidor; chamadas de IA respondem 503.")
            self.model = None
            self.flash_model = None

    @property
    def configured(self) -> bool:
        """True quando há modelo Gemini configurado no servidor."""
        return self.model is not None

    @staticmethod
    def _confidence_of(data: dict) -> float | None:
        """Confiança 0–1 declarada pelo modelo no JSON (ou None)."""
        value = data.get("confidence")
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return max(0.0, min(1.0, float(value)))
        return None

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

        Etapa 5 (A5): o esquema exigido do modelo inclui `confidence`
        (0–1) e `confidence_of` é passado ao `run_guarded_json` — é
        isso que ativa a abstenção (ABSTAIN_BELOW = 0.6) deixada
        inativa na Etapa 4. Sem GEMINI_API_KEY, levanta AiGuardError
        503 em vez de devolver resposta simulada; o chamador
        (reasoning_node) cai no fallback por regras.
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
                "confidence": None,
            }
        if not self.model:
            raise AiGuardError(503, "Gemini não configurado no servidor (GEMINI_API_KEY).")
        try:
            guarded = await run_guarded_json(
                operation="reasoning.analyze_symptoms",
                prompt=prompt,
                call_model=lambda masked_prompt: self.model.generate_content(masked_prompt).text,
                required_keys=["clinical_rationale", "recommended_interventions", "confidence"],
                confidence_of=self._confidence_of,
                user_id=user_id,
            )
        except AiGuardError as exc:
            logger.warning(f"Gemini analyze_symptoms guardrail ({exc.status}): {exc.message}")
            return {
                "rationale": "Não foi possível gerar a análise no momento.",
                "interventions": ["Consulte um médico para avaliação detalhada."],
                "guard_flags": exc.flags,
                "abstained": False,
                "confidence": None,
            }
        return {
            "rationale": guarded.data.get("clinical_rationale", ""),
            "interventions": guarded.data.get("recommended_interventions", []),
            "guard_flags": guarded.flags,
            "abstained": guarded.abstained,
            "confidence": self._confidence_of(guarded.data),
        }

    async def interpret_risk(
        self, risk_data: dict, user_id: Optional[str] = None
    ) -> tuple[str, list[str], dict]:
        """
        Takes numerical risk scores and SHAP factors and uses Gemini to
        generate a human-readable clinical summary and recommendations.

        Etapa 4 (M3): mesma cadeia de guardrails de `analyze_symptoms`.
        Devolve (summary, recommendations, guard_info) — `guard_info`
        tem `flags`, `abstained`, `correlation_id` e `gemini_configured`.

        Etapa 5 (A5): o prompt exige `confidence` (0–1) no JSON e o
        `confidence_of` é passado ao `run_guarded_json`, ativando a
        abstenção. Sem modelo, devolve interpretação DETERMINÍSTICA por
        regras, marcada com `gemini_configured=False` e flag
        `gemini_nao_configurado` — nunca finge ser saída do Gemini.
        """
        if not self.model:
            top = max(risk_data.get("risk_scores", {}) or {"general": 0}, key=lambda k: risk_data["risk_scores"][k])
            return (
                "Interpretação por regras (Gemini não configurado): o maior "
                f"risco estimado foi em {top} (score "
                f"{risk_data.get('overall_risk', 0):.0f}/100). Isto não é um "
                "diagnóstico — é um indicador educativo.",
                [
                    "Agende uma consulta preventiva.",
                    "Mantenha um diário de sintomas.",
                ],
                {"flags": ["gemini_nao_configurado"], "abstained": False,
                 "correlation_id": None, "gemini_configured": False},
            )

        prompt = f"""
        Você é um assistente médico especialista de IA da Clyro Med (Powered by Gemini).
        Você analisa os dados preditivos de algoritmos de Machine Learning e fornece
        uma interpretação amigável e educativa.

        ATENÇÃO: Inclua um tom profissional, acolhedor e deixe claro que isso NÃO é um diagnóstico definitivo,
        mas uma sugestão educativa.

        DADOS RECEBIDOS:
        Sintomas Relatados: {risk_data['symptoms']}
        Score Geral de Risco (0-100): {risk_data['overall_risk']}
        Scores por Especialidade: {json.dumps(risk_data['risk_scores'])}
        Fatores de Maior Impacto: {json.dumps(risk_data['shap_factors'])}

        TAREFA:
        Retorne um objeto JSON estrito com as seguintes chaves:
        - "summary": Uma string contendo um parágrafo resumindo o quadro clínico e os principais fatores que aumentaram o risco.
        - "recommendations": Uma lista de strings com 3 a 5 ações práticas para o paciente realizar (ex: procurar um especialista X, melhorar Y).
        - "confidence": Um número entre 0 e 1 com a sua confiança na interpretação (abaixo de 0,6 a saída vai para revisão humana).

        Não inclua markdown fora do JSON. Apenas o JSON puro.
        """

        try:
            guarded = await run_guarded_json(
                operation="predictive.interpret_risk",
                prompt=prompt,
                call_model=lambda masked_prompt: self.model.generate_content(masked_prompt).text,
                required_keys=["summary", "recommendations", "confidence"],
                confidence_of=self._confidence_of,
                user_id=user_id,
            )
        except AiGuardError as exc:
            logger.warning(f"Gemini interpret_risk guardrail ({exc.status}): {exc.message}")
            return "Não foi possível gerar a interpretação no momento.", [
                "Consulte um médico para avaliação detalhada.",
            ], {"flags": exc.flags, "abstained": False, "correlation_id": None,
                "gemini_configured": True}
        return (
            guarded.data.get("summary", ""),
            guarded.data.get("recommendations", []),
            {"flags": guarded.flags, "abstained": guarded.abstained,
             "correlation_id": guarded.correlation_id, "gemini_configured": True,
             "confidence": self._confidence_of(guarded.data)},
        )

    async def triage_symptoms(
        self, symptoms: str, user_id: Optional[str] = None
    ) -> dict[str, Any]:
        """Triagem por especialidade via proxy do backend (Etapa 5, A7).

        Devolve {"specialty_key", "confidence", "guard_flags",
        "abstained"}. Sem modelo, levanta AiGuardError 503. Com
        abstenção (confiança < 0,6), o chamador deve usar 'specGeneral'
        e encaminhar para avaliação humana.
        """
        verdict = detect_prompt_injection(symptoms)
        if verdict.blocked:
            return {"specialty_key": "specGeneral", "confidence": None,
                    "guard_flags": [verdict.reason or "padrao_injecao"], "abstained": True}
        if not self.model:
            raise AiGuardError(503, "Gemini não configurado no servidor (GEMINI_API_KEY).")
        prompt = f"""
        Você é um sistema de triagem médica da Clyro Med. Analise os sintomas
        e devolva SOMENTE um JSON com:
        - "specialty_key": uma destas chaves — specCardio, specNeuro, specDerma,
          specOrtho, specPsych, specNutri, specGeneral, specPediat (só para criança/bebê).
        - "confidence": número entre 0 e 1 com a sua confiança na escolha.

        Regras: cardiologia = palpitação/pressão alta/dor no peito/falta de ar ao esforço;
        neurologia = enxaqueca/convulsão/dormência/perda de memória/tontura;
        dermatologia = erupções/acne/manchas/queda de cabelo; ortopedia = dor articular/
        lombar/fratura/artrite; psicologia = ansiedade/depressão/burnout/insônia;
        nutrição = peso/dieta/intolerância; pediatria SÓ se mencionar criança/bebê;
        caso vago ou misto = specGeneral.

        Sintomas: "{symptoms}"
        """
        guarded = await run_guarded_json(
            operation="ai.triage_symptoms",
            prompt=prompt,
            call_model=lambda masked_prompt: self.model.generate_content(masked_prompt).text,
            required_keys=["specialty_key", "confidence"],
            confidence_of=self._confidence_of,
            user_id=user_id,
        )
        key = guarded.data.get("specialty_key", "specGeneral")
        if key not in {"specCardio", "specNeuro", "specDerma", "specOrtho",
                       "specPsych", "specNutri", "specGeneral", "specPediat"}:
            key = "specGeneral"
        return {"specialty_key": key, "confidence": self._confidence_of(guarded.data),
                "guard_flags": guarded.flags, "abstained": guarded.abstained}

    async def analyze_document(
        self, image_bytes: bytes, mime_type: str, user_id: Optional[str] = None
    ) -> dict[str, Any]:
        """Extrai marcadores de um exame (imagem) via Gemini multimodal.

        Proxy do backend (Etapa 5, A7) para o analyzeMedicalDocument do
        Angular. Sem modelo, levanta AiGuardError 503. A resposta passa
        pela injeção/DLP via guardrails (o texto do modelo é validado
        como JSON e segredos são redigidos); a imagem nunca sai do
        servidor para outro lugar além do Gemini.
        """
        if not self.model:
            raise AiGuardError(503, "Gemini não configurado no servidor (GEMINI_API_KEY).")
        import base64

        from app.services.guardrails import redact_secrets_deep

        prompt = (
            "Analyze this medical exam image. Identify ONLY abnormal values related to "
            "stress, fatigue, or general health (e.g., Cortisol, Vitamin D, Iron, TSH, "
            "Glucose, Heart Rate). Return a JSON object with a single property 'markers' "
            "which is an array of strings formatted exactly like \"Biomarker: Status\" "
            "(e.g., \"Cortisol: High\", \"Vit D: Low\"). If the document is not readable or "
            "has no relevant data, return an empty array. Also include 'confidence': a "
            "number between 0 and 1 for your confidence in the extraction."
        )
        try:
            response = self.flash_model.generate_content(
                [{"mime_type": mime_type, "data": base64.b64encode(image_bytes).decode()},
                 {"text": prompt}]
            )
            text = (response.text or "").strip()
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"Gemini analyze_document falhou ({exc}).")
            raise AiGuardError(502, f"Falha no serviço de IA: {exc}") from exc
        if text.startswith("```json"):
            text = text[7:]
        if text.endswith("```"):
            text = text[:-3]
        try:
            parsed = json.loads(text.strip())
        except ValueError as exc:
            raise AiGuardError(422, "A resposta da IA não é JSON válido.") from exc
        cleaned, dlp_found = redact_secrets_deep(parsed)
        confidence = self._confidence_of(cleaned) if isinstance(cleaned, dict) else None
        from app.services.guardrails import should_abstain

        abstained = should_abstain(confidence)
        return {"markers": cleaned.get("markers", []) if isinstance(cleaned, dict) else [],
                "confidence": confidence, "abstained": abstained,
                "guard_flags": [f"dlp:{k}" for k in dlp_found] if dlp_found else []}

def get_gemini_service(settings: Settings = Depends(get_settings)) -> GeminiService:
    return GeminiService(settings)

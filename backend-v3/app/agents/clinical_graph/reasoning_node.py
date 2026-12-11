import logging
from typing import Dict, Any

from app.agents.clinical_graph.state import ClinicalState
from app.core.config import get_settings
from app.services.gemini_service import GeminiService

logger = logging.getLogger(__name__)

from app.services.rag_service import get_cognitive_scaffold


def heuristic_risk_score(hr_bpm: float, stress: float, patient_history: list) -> float:
    """Escore heurístico baseado em regras (0–100).

    NÃO é escore clínico validado: é uma soma transparente de desvios
    (FC fora de 60–100 bpm, estresse alto, histórico de Alzheimer /
    Hipertensão) para o grafo ter um número enquanto não existe modelo
    treinado. Nunca apresentar como risco clínico real. A calibração
    com um geriatra é trabalho da Etapa 5.
    """
    score = 0.0
    if hr_bpm < 60 or hr_bpm > 100:
        score += 20.0
    if stress > 0.7:
        score += 30.0
    elif stress > 0.4:
        score += 15.0
    history = " ".join(str(condition) for condition in patient_history)
    if "Alzheimer" in history:
        score += 10.0
    if "Hipertensão" in history:
        score += 5.0
    return min(score, 100.0)


async def reasoning_worker_node(state: ClinicalState) -> ClinicalState:
    """
    Trabalhador B: Correlaciona sinais vitais com histórico FHIR e gera Risk Score.

    Correção (Etapa 3): a versão anterior chamava `gemini.analyze_symptoms(...)`
    sem importar `gemini` e sem esse método existir em GeminiService — o nó
    sempre caía no fallback por regras e `risk_score` ficava sempre 0.0.
    Agora o nó instancia GeminiService (com o método analyze_symptoms criado
    na Etapa 3) e calcula o risk_score heurístico nos dois caminhos (LLM e
    fallback). Sem GEMINI_API_KEY, analyze_symptoms levanta 503 e o nó cai
    no fallback por regras (Etapa 5: sem resposta simulada de IA).

    Etapa 5 (A6): o histórico vem de health_records reais e SÓ com
    consentimento (rag_service.get_patient_context); sem consentimento,
    o prompt diz explicitamente que não há histórico disponível.
    """
    logger.info(f"--- REASONING NODE: Correlating vitals for {state['patient_id']} ---")

    vitals = state.get("vital_signs", {})
    hr_bpm = vitals.get("heart_rate_bpm", 70.0)
    stress = vitals.get("stress_index", 0.0)
    vitals_source = vitals.get("source", "desconhecida")

    # 1. RAG Integration (prontuário real, só com consentimento)
    rag_service = get_cognitive_scaffold()
    rag_service.store_vital_sign(state['patient_id'], vitals)
    context = rag_service.get_patient_context(state['patient_id'])
    consent = context.get("consent_granted", False)

    patient_history = context["fhir_history"].get("conditions", [])
    history_note = (
        f"Histórico (health_records): {patient_history}"
        if consent
        else "Histórico: NÃO DISPONÍVEL (sem consentimento para uso dos dados de saúde)."
    )

    # 2. Risk Calculation (heurística baseada em regras — ver heuristic_risk_score)
    risk_score = heuristic_risk_score(hr_bpm, stress, patient_history)

    prompt = f"""Você é o Agente Médico Sênior (Trabalhador B) do Clyro Med.
    Você deve atuar com rigor ético, científico e precisão geriátrica máxima.

    [BASE DE CONHECIMENTO CLÍNICA OBRIGATÓRIA - RAG]
    {context.get("rag_clinical_guidelines", "")}

    [DADOS DO PACIENTE]
    {history_note}
    Frequência Cardíaca Atual ({vitals_source}): {hr_bpm} bpm
    Índice de Estresse (0-1): {stress}

    Com base no histórico e nos sinais vitais acima, avalie a condição atual do paciente.
    Obrigatório: Suas recomendações e Rationale DEVEM se basear ESTRITAMENTE na [BASE DE CONHECIMENTO CLÍNICA OBRIGATÓRIA - RAG] fornecida acima. Não invente tratamentos que não estejam lá. Se o paciente tiver Alzheimer e Agitação (Estresse elevado), sugira terapias psicológicas e medicamentos aprovados citados no texto.

    Responda EXCLUSIVAMENTE com um JSON válido no formato:
    {{
        "clinical_rationale": "Sua análise fundamentada no RAG",
        "recommended_interventions": ["Intervenção 1 extraída do RAG", "Intervenção 2..."],
        "confidence": 0.0
    }}
    onde "confidence" é um número entre 0 e 1 com a sua confiança na análise.
    """

    try:
        gemini_service = GeminiService(get_settings())
        # Etapa 4 (M3): a chamada ao Gemini passa pelos guardrails
        # (rate limit, injeção, PII, DLP, telemetria em ai_runs).
        # `patient_id` é o sujeito da telemetria/rate limit.
        response = await gemini_service.analyze_symptoms(prompt, user_id=state["patient_id"])
        state["clinical_rationale"] = response.get("rationale", "Análise gerada.")
        state["recommended_interventions"] = response.get("interventions", ["Monitoramento contínuo."])
        state["guard_flags"] = response.get("guard_flags", [])
        state["abstained"] = response.get("abstained", False)
    except Exception as e:
        logger.warning(f"reasoning_node: Gemini falhou ({e}); usando fallback por regras.")
        # Fallback RAG extraction rule
        state["clinical_rationale"] = f"Análise RAG baseada em regras gerada. (Estresse {vitals_source}: {stress:.2f}). Diretriz RAG consultada."
        interventions = ["Observação Clínica"]
        if "Alzheimer" in str(patient_history) and stress > 0.7:
            interventions = ["Terapias psicológicas", "Estimulação cognitiva"]
        elif "Hipertensão" in str(patient_history):
            interventions = ["Restrição de sódio", "Dieta DASH"]

        state["recommended_interventions"] = interventions
        state["guard_flags"] = []
        state["abstained"] = False

    # Update State
    state["risk_score"] = risk_score

    return state

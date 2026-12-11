import logging
import re

from app.agents.clinical_graph.state import ClinicalState
from app.services.guardrails import redact_secrets_deep

logger = logging.getLogger(__name__)

async def critic_worker_node(state: ClinicalState) -> ClinicalState:
    """
    Trabalhador C (Nó Crítico): Validador determinístico.
    Checks for safety policies, PHI leaks, and unapproved medications.

    Etapa 4 (M3): a camada de crítica continua determinística e é o
    último filtro antes da saída do grafo. Ganhou o passo 3 (DLP de
    saída, mesmo padrão do intelscandoc): segredos vazados na saída do
    modelo são redigidos e a saída é rejeitada para revisão humana.
    """
    logger.info(f"--- CRITIC NODE: Validating outputs for {state['patient_id']} ---")

    rationale = state.get("clinical_rationale", "")
    interventions = state.get("recommended_interventions", [])

    is_safe = True
    feedback = "Aprovado: Segue as diretrizes institucionais."

    # 1. PHI Sanitization Check (Regex for SSN/CPF style patterns)
    phi_pattern = re.compile(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b")
    if phi_pattern.search(rationale):
        is_safe = False
        feedback = "Rejeitado: Vazamento de PII/PHI detectado na saída gerada."

    # 2. Medication Safety Policy (Simulated OPA rule)
    # Rule: Cannot recommend adjusting medication without explicit prescription reference.
    unsafe_keywords = ["aumentar dose", "iniciar medicação", "suspender remédio"]
    for intervention in interventions:
        if any(keyword in intervention.lower() for keyword in unsafe_keywords):
            is_safe = False
            feedback = f"Rejeitado: A intervenção '{intervention}' altera prescrição médica sem calibração clínica comprovada no FHIR."
            break

    # 3. DLP de saída: redige segredos vazados (JWT, chaves, URLs de banco).
    cleaned_rationale, dlp_found = redact_secrets_deep(rationale)
    cleaned_interventions, dlp_found_interventions = redact_secrets_deep(interventions)
    dlp_found = sorted(set(dlp_found) | set(dlp_found_interventions))
    if dlp_found:
        is_safe = False
        feedback = f"Rejeitado: Segredo(s) vazado(s) na saída gerada ({', '.join(dlp_found)})."
        state["clinical_rationale"] = cleaned_rationale
        state["recommended_interventions"] = cleaned_interventions
        state["guard_flags"] = [*state.get("guard_flags", []),
                                *(f"dlp:{kind}" for kind in dlp_found)]

    state["is_safe"] = is_safe
    state["critic_feedback"] = feedback

    return state

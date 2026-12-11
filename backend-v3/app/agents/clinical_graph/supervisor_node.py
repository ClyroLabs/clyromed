import logging
from typing import Dict, Any

from langgraph.graph import StateGraph, END
from app.agents.clinical_graph.state import ClinicalState
from app.agents.clinical_graph.multimodal_node import multimodal_worker_node
from app.agents.clinical_graph.reasoning_node import reasoning_worker_node
from app.agents.clinical_graph.critic_node import critic_worker_node

logger = logging.getLogger(__name__)

# --- LangGraph Orchestration ---

def should_continue(state: ClinicalState) -> str:
    """
    Condição de roteamento baseada na saída do Nó Crítico.
    """
    if state.get("is_safe", False):
        return "end"
    else:
        # Se falhou na validação de segurança, pode acionar fallback protocol
        return "fallback"

def fallback_node(state: ClinicalState) -> ClinicalState:
    logger.warning(f"FALLBACK TRIGGERED for {state['patient_id']}: {state['critic_feedback']}")
    state["clinical_rationale"] = "Fallback Protocol: Necessária avaliação médica manual imediata."
    state["recommended_interventions"] = ["Ligar para Emergência / Médico Responsável"]
    return state

# 1. Initialize State Graph
workflow = StateGraph(ClinicalState)

# 2. Add Nodes
workflow.add_node("multimodal", multimodal_worker_node)
workflow.add_node("reasoning", reasoning_worker_node)
workflow.add_node("critic", critic_worker_node)
workflow.add_node("fallback", fallback_node)

# 3. Add Edges (Linear for now, until Critic)
workflow.set_entry_point("multimodal")
workflow.add_edge("multimodal", "reasoning")
workflow.add_edge("reasoning", "critic")

# 4. Add Conditional Edges based on Critic output
workflow.add_conditional_edges(
    "critic",
    should_continue,
    {
        "end": END,
        "fallback": "fallback"
    }
)
workflow.add_edge("fallback", END)

# 5. Compile Graph
clinical_app = workflow.compile()

async def run_clinical_workflow(
    patient_id: str, session_id: str, vital_signs: Dict[str, Any] | None = None
) -> Dict[str, Any]:
    """
    Interface de entrada do Supervisor Node.
    Aciona o motor LangGraph completo.

    `vital_signs` (opcional): vitais medidos informados pelo chamador
    (wearable/manual). Sem eles, o nó multimodal usa a simulação
    explícita de rPPG (source "rPPG_SIMULADO").
    """
    initial_state = ClinicalState(
        patient_id=patient_id,
        session_id=session_id,
        vital_signs={},
        vital_signs_input=vital_signs or {},
        facial_aus=[],
        risk_score=0.0,
        clinical_rationale="",
        recommended_interventions=[],
        is_safe=False,
        critic_feedback="",
        next=""
    )
    
    logger.info(f"STARTING CLINICAL WORKFLOW for {patient_id}")
    
    # LangGraph invoca os nós de forma async (invoke/ainvoke)
    final_state = await clinical_app.ainvoke(initial_state)
    
    return final_state

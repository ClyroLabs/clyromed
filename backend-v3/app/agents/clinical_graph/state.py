from typing import TypedDict, Annotated, List, Dict, Any

try:
    from typing import NotRequired
except ImportError:  # Python < 3.11
    from typing_extensions import NotRequired  # type: ignore[no-redef]
import operator

class ClinicalState(TypedDict):
    """
    Estado global do Grafo Clínico LangGraph.
    Passado entre os nós (Supervisor -> Multimodal -> Clínico -> Crítico).
    """
    patient_id: str
    session_id: str

    # Multimodal output
    vital_signs: Dict[str, Any]
    facial_aus: List[str]

    # Clinical Reasoning output
    risk_score: float
    clinical_rationale: str
    recommended_interventions: List[str]

    # Critic validation output
    is_safe: bool
    critic_feedback: str

    # Next node to route to
    next: str

    # Etapa 4 (M3): guardrails da chamada ao Gemini no reasoning_node.
    # `guard_flags` traz as flags da cadeia (ex.: pii_masked, dlp:*);
    # `abstained` indica que a saída deve ir para revisão humana.
    guard_flags: NotRequired[List[str]]
    abstained: NotRequired[bool]

    # Etapa 5 (A6): vitais medidos informados pelo chamador
    # (wearable/manual); quando presentes, o nó multimodal usa estes
    # valores em vez da simulação explícita de rPPG.
    vital_signs_input: NotRequired[Dict[str, Any]]

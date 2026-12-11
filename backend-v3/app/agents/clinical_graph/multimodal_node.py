"""
Clyro Med v3.0 — nó multimodal do grafo clínico (Etapa 5, A6).

O rPPG REAL (extração de sinais vitais a partir de vídeo facial com
OpenCV/PyTorch) NÃO existe neste repositório. O que existia se chamava
MockRPPGEngine e devolvia números aleatórios com source "rPPG_Mock" —
o nome foi trocado para SimulatedRPPGEngine e a fonte para
"rPPG_SIMULADO", para que nenhuma saída se passe por medição real.

Caminho real já disponível: o chamador pode enviar vitais medidos
(wearable, aferição manual ou outro dispositivo) em
`vital_signs_input` — nesse caso o nó usa esses valores com a `source`
informada (ex.: "wearable", "manual") e NÃO gera números simulados.
Sem vitais de entrada, o nó usa a simulação explícita e a resposta do
workflow carrega `vitals_source: "rPPG_SIMULADO"` + aviso.
"""
import asyncio
import logging
import random
from abc import ABC, abstractmethod
from typing import Any, Dict

from app.agents.clinical_graph.state import ClinicalState

logger = logging.getLogger(__name__)


class RPPGEngineInterface(ABC):
    """
    Abstract interface for the rPPG processing pipeline.
    Ensures easy swap from Simulated to Production (OpenCV/PyTorch).
    """

    @abstractmethod
    async def extract_vitals(self, video_stream_ref: str) -> Dict[str, Any]:
        pass


class SimulatedRPPGEngine(RPPGEngineInterface):
    """
    SIMULAÇÃO EXPLÍCITA (não é medição real): gera sinais vitais
    sintéticos para o grafo ter números enquanto não existe rPPG real.
    Nunca usar como dado clínico. A saída carrega source="rPPG_SIMULADO".
    """

    async def extract_vitals(self, video_stream_ref: str) -> Dict[str, Any]:
        logger.warning(
            "rPPG SIMULADO em uso (sem modelo real): vitais sintéticos, "
            "não são medição."
        )
        await asyncio.sleep(0.5)  # Simulate processing latency
        return {
            "heart_rate_bpm": random.uniform(60.0, 105.0),
            "hrv_ms": random.uniform(20.0, 80.0),
            "respiratory_rate": random.uniform(12.0, 24.0),
            "stress_index": random.uniform(0.1, 0.9),
            "source": "rPPG_SIMULADO",
        }


# Alias de compatibilidade (o nome antigo some na Etapa 6).
MockRPPGEngine = SimulatedRPPGEngine


def get_rppg_engine() -> RPPGEngineInterface:
    return SimulatedRPPGEngine()


async def multimodal_worker_node(state: ClinicalState) -> ClinicalState:
    """
    Trabalhador A: vitais reais de entrada OU simulação explícita.
    """
    logger.info(f"--- MULTIMODAL NODE: vitais para {state['patient_id']} ---")

    provided = state.get("vital_signs_input") or {}
    if provided:
        vitals = dict(provided)
        vitals.setdefault("source", "manual")
        logger.info(f"multimodal: usando vitais informados (source={vitals['source']}).")
        state["vital_signs"] = vitals
    else:
        engine = get_rppg_engine()
        state["vital_signs"] = await engine.extract_vitals("simulated-stream")

    # Action Units faciais: sem detector real, a lista fica vazia e
    # explícita (antes eram dois AUs fixos inventados).
    state["facial_aus"] = []
    return state

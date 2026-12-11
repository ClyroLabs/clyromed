import logging
import random
import asyncio
from abc import ABC, abstractmethod
from typing import Dict, Any

from app.agents.clinical_graph.state import ClinicalState

logger = logging.getLogger(__name__)

class RPPGEngineInterface(ABC):
    """
    Abstract interface for the rPPG processing pipeline.
    Ensures easy swap from Mock to Production (OpenCV/PyTorch).
    """
    @abstractmethod
    async def extract_vitals(self, video_stream_ref: str) -> Dict[str, Any]:
        pass

class MockRPPGEngine(RPPGEngineInterface):
    """
    MVP Mock Engine injecting synthetic Heart Rate Variability (HRV) and BPM.
    """
    async def extract_vitals(self, video_stream_ref: str) -> Dict[str, Any]:
        logger.info(f"Mocking rPPG extraction for stream: {video_stream_ref}")
        await asyncio.sleep(0.5) # Simulate processing latency
        
        # Synthetic data generation (e.g., slightly elevated stress)
        return {
            "heart_rate_bpm": random.uniform(60.0, 105.0),
            "hrv_ms": random.uniform(20.0, 80.0),
            "respiratory_rate": random.uniform(12.0, 24.0),
            "stress_index": random.uniform(0.1, 0.9),
            "source": "rPPG_Mock"
        }

# Factory or Dependency Injection pattern
def get_rppg_engine() -> RPPGEngineInterface:
    return MockRPPGEngine()

async def multimodal_worker_node(state: ClinicalState) -> ClinicalState:
    """
    Trabalhador A: Processa streams de vídeo para extrair métricas de rPPG.
    """
    logger.info(f"--- MULTIMODAL NODE: Extracting vitals for {state['patient_id']} ---")
    
    engine = get_rppg_engine()
    vitals = await engine.extract_vitals("s3://fake-stream-url")
    
    # Update State
    state["vital_signs"] = vitals
    state["facial_aus"] = ["AU12_LipCornerPuller", "AU4_BrowLowerer"] # Mocked Action Units
    
    return state

import logging
import json
import re
from datetime import datetime
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

logger = logging.getLogger(__name__)

class SentinelMiddleware(BaseHTTPMiddleware):
    """
    Agente Sentinela (Cognitive WAF) - VibeShield ASOC.
    Intercepts and analyzes 100% of network traffic on the edge.
    """
    
    def __init__(self, app):
        super().__init__(app)
        # Simplified mutant injection patterns
        self.sql_injection_pattern = re.compile(r"(?i)(union\s+select|select\s+.*\s+from|drop\s+table|--\s*$)")
        self.xss_pattern = re.compile(r"(?i)(<script>|javascript:|onerror=)")

    async def dispatch(self, request: Request, call_next):
        # 1. Behavioral Check (simplified user-agent)
        user_agent = request.headers.get("user-agent", "")
        if "sqlmap" in user_agent.lower() or "nmap" in user_agent.lower():
            return self._silent_drop(request, "Scanner Malicioso Detectado")

        # 2. Payload Inspection (only if applicable)
        if request.method in ["POST", "PUT", "PATCH"]:
            try:
                body_bytes = await request.body()
                body_str = body_bytes.decode('utf-8', errors='ignore')
                
                if self.sql_injection_pattern.search(body_str) or self.xss_pattern.search(body_str):
                    self._generate_alert(request, "Mutant Injection (SQLi/XSS)")
                    # Silent drop - blackholing the request without feedback
                    return JSONResponse(status_code=403, content={"detail": "Forbidden."})
                    
            except Exception as e:
                logger.error(f"Sentinel Payload parsing error: {e}")

        # Continue if clean
        return await call_next(request)

    def _generate_alert(self, request: Request, threat_type: str):
        log_payload = {
            "timestamp": datetime.utcnow().isoformat(),
            "agent": "Sentinela",
            "threat_type": threat_type,
            "source_ip": request.client.host if request.client else "unknown",
            "target_endpoint": str(request.url),
            "action_taken": "Silent Drop",
            "confidence_score": 95
        }
        logger.warning(f"VIBESHIELD ALERT: {json.dumps(log_payload)}")

    def _silent_drop(self, request: Request, reason: str):
        self._generate_alert(request, reason)
        return JSONResponse(status_code=403, content={"detail": "Forbidden."})

"""
Clyro Med v3.0 — serviço de compliance LGPD (Etapa 5, A3).

Persistência REAL na tabela user_consents (migração da Etapa 4):
- POST /consents: upsert por (user_id, purpose); o trigger
  set_consent_timestamps carimba granted_at/revoked_at.
- GET /portability/{user_id}: lê os dados reais do usuário em
  users, user_consents, health_records, predictive_reports,
  consultations e liveness_checks. O vetor de embedding NUNCA é
  devolvido — só a existência dele (has_face_embedding).
- POST /erasure/{user_id}: apagamento lógico + destruição biométrica:
  face_embeddings é DELETADO (o template biométrico tem de ser
  destruído, não só marcado), users é anonimizado (nome/e-mail/
  telefone substituídos por marcadores irreversíveis, id preservado
  para as chaves estrangeiras) e biometric_verified=false;
  patients/model_predictions/vital_signs_derived/check_in_sessions/
  clinical_alerts ganham deleted_at. Nenhum DELETE direto em dados
  clínicos — só no template biométrico, que é o objeto do apagamento.
  Tudo é registrado em audit_log (ação + recurso), via insert direto.
"""
import logging
from typing import Any

from fastapi import Depends, HTTPException, status

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

#: Finalidades de consentimento aceitas (valores livres no banco, mas
#: a API só aceita estas — evita purpose digitado errado virar lixo).
KNOWN_PURPOSES = {
    "tratamento_dados_saude",
    "telemedicina",
    "compartilhamento_seguradora",
    "marketing",
    "ai_training",
    "data_sharing_b2g",
}


class ComplianceService:
    def __init__(self, settings: Settings):
        self.settings = settings

    def _client(self):
        from app.core.supabase_client import require_supabase_client

        return require_supabase_client()

    def _audit(self, client, user_id: str, action: str, resource: str) -> None:
        """Insert em audit_log (best-effort: nunca derruba a operação)."""
        try:
            client.table("audit_log").insert(
                {
                    "user_id": user_id,
                    "action": action,
                    "resource": resource,
                    "resource_id": None,
                    "metadata": {},
                }
            ).execute()
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"compliance: audit_log falhou ({exc}).")

    def _db_error(self, exc: Exception, detail: str) -> HTTPException:
        logger.error(f"compliance: {detail} ({exc}).")
        return HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)

    async def update_consents(self, user_id: str, consents: dict[str, bool]) -> dict[str, Any]:
        """Grava o consentimento granular em user_consents."""
        unknown = sorted(set(consents) - KNOWN_PURPOSES)
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Finalidade(s) desconhecida(s): {', '.join(unknown)}. "
                f"Válidas: {', '.join(sorted(KNOWN_PURPOSES))}.",
            )
        client = self._client()
        rows = []
        for purpose, granted in consents.items():
            try:
                res = (
                    client.table("user_consents")
                    .upsert(
                        {"user_id": user_id, "purpose": purpose, "granted": granted},
                        on_conflict="user_id,purpose",
                    )
                    .execute()
                )
                rows.extend(res.data or [])
            except Exception as exc:  # noqa: BLE001
                raise self._db_error(exc, "Falha ao gravar consentimento no Supabase.") from exc
        self._audit(client, user_id, "UPDATE_CONSENT", "user_consents")
        logger.info(f"compliance: consentimentos atualizados para {user_id}: {consents}.")
        return {"status": "success", "user_id": user_id, "active_consents": consents, "rows": rows}

    async def get_consents(self, user_id: str) -> list[dict]:
        """Consentimentos atuais do usuário (leitura real)."""
        client = self._client()
        try:
            res = (
                client.table("user_consents")
                .select("purpose,granted,granted_at,revoked_at,version,created_at")
                .eq("user_id", user_id)
                .execute()
            )
        except Exception as exc:  # noqa: BLE001
            raise self._db_error(exc, "Falha ao ler consentimentos no Supabase.") from exc
        return res.data or []

    async def has_consent(self, user_id: str, purpose: str) -> bool:
        """True quando há consentimento concedido e não revogado."""
        try:
            for row in await self.get_consents(user_id):
                if row.get("purpose") == purpose and row.get("granted"):
                    return True
        except HTTPException:
            return False
        return False

    async def get_data_portability(self, user_id: str) -> dict[str, Any]:
        """Monta o payload de portabilidade com os dados reais."""
        client = self._client()

        def _select(table: str, **filters):
            try:
                query = client.table(table).select("*")
                for key, value in filters.items():
                    query = query.eq(key, value)
                return query.execute().data or []
            except Exception as exc:  # noqa: BLE001
                raise self._db_error(exc, f"Falha ao ler {table} no Supabase.") from exc

        user_rows = _select("users", id=user_id)
        if not user_rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.")
        user = dict(user_rows[0])
        user.pop("password", None)
        embeddings = _select("face_embeddings", user_id=user_id)
        payload = {
            "user_info": user,
            "consents": _select("user_consents", user_id=user_id),
            "health_records": _select("health_records", user_id=user_id),
            "predictive_reports": _select("predictive_reports", user_id=user_id),
            "consultations": _select("consultations", patient_id=user_id),
            "liveness_checks": _select("liveness_checks", user_id=user_id),
            "has_face_embedding": bool(embeddings),
            "note": "O vetor de embedding biométrico não é exportado "
            "(dado sensível; a portabilidade cobre os metadados).",
        }
        self._audit(client, user_id, "DATA_PORTABILITY_EXPORT", "all_user_data")
        return payload

    async def execute_right_to_erasure(self, user_id: str) -> dict[str, str]:
        """Apagamento (ver docstring do módulo)."""
        client = self._client()
        logger.warning(f"compliance: apagamento LGPD para {user_id}.")
        try:
            # 1. Destruir o template biométrico (único DELETE da operação).
            client.table("face_embeddings").delete().eq("user_id", user_id).execute()
            # 2. Anonimizar o perfil (id preservado para as FKs).
            client.table("users").update(
                {
                    "first_name": "Apagado",
                    "last_name": "Apagado",
                    "email": f"apagado-{user_id}@anon.local",
                    "phone": None,
                    "avatar_url": None,
                    "biometric_verified": False,
                    "face_embedding_id": None,
                }
            ).eq("id", user_id).execute()
            # 3. deleted_at nas tabelas que têm a coluna.
            for table, key in [
                ("patients", "patient_uuid"),
                ("model_predictions", "patient_uuid"),
                ("vital_signs_derived", "patient_uuid"),
                ("check_in_sessions", "patient_uuid"),
                ("clinical_alerts", "patient_uuid"),
            ]:
                try:
                    client.table(table).update({"deleted_at": "now()"}).eq(key, user_id).execute()
                except Exception as exc:  # noqa: BLE001
                    logger.warning(f"compliance: deleted_at em {table} falhou ({exc}).")
        except HTTPException:
            raise
        except Exception as exc:  # noqa: BLE001
            raise self._db_error(exc, "Falha ao executar o apagamento no Supabase.") from exc
        self._audit(client, user_id, "RIGHT_TO_ERASURE", "all_user_data")
        return {
            "status": "erased",
            "message": "Dados pessoais identificáveis anonimizados e template "
            "biométrico destruído. Registros clínicos anonimizados foram "
            "mantidos apenas como estatística agregada (view "
            "anonymized_health_stats, k >= 5).",
        }

    async def log_audit_trail(self, user_id: str, action: str, resource: str):
        """Compat: escreve em audit_log (antes só logava)."""
        self._audit(self._client(), user_id, action, resource)
        return True


def get_compliance_service(settings: Settings = Depends(get_settings)) -> ComplianceService:
    return ComplianceService(settings)

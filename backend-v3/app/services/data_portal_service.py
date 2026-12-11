"""
Clyro Med v3.0 — serviço do portal de dados B2G/B2B (Etapa 5, A4).

Leitura REAL da view anonymized_health_stats (migração da Etapa 4,
k-anonimato >= 5 garantido pelo HAVING COUNT(*) >= 5 da view — nenhum
grupo com menos de 5 registros aparece). A view da Etapa 4 agrupa por
period (mês), age_group, region e record_type, com record_count,
avg_risk_score e median_risk_score.

Exportação: cria um job REAL na tabela data_export_jobs (migração
20261210_etapa5_data_export_jobs.sql, Etapa 5) com status `queued` e
devolve o job_id persistido; o worker que gera o arquivo (CSV/JSON/
FHIR, com o mesmo k-anonimato da view) é trabalho posterior — o job
não finge que o arquivo já existe: GET /export/{job_id} devolve o
status real. Sem Supabase, 503; sem as tabelas, 502 honesto.
"""
import logging
import uuid

from fastapi import Depends, HTTPException, status

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class DataPortalService:
    def __init__(self, settings: Settings):
        self.settings = settings

    def _client(self):
        from app.core.supabase_client import require_supabase_client

        return require_supabase_client()

    async def get_portal_stats(self) -> dict:
        """Agrega a view anonymized_health_stats (sem números fixos)."""
        client = self._client()
        try:
            res = client.table("anonymized_health_stats").select("*").execute()
        except Exception as exc:  # noqa: BLE001
            logger.error(f"data-portal: leitura da view falhou ({exc}).")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Falha ao ler anonymized_health_stats no Supabase "
                "(aplicar a migração da Etapa 4 — ver supabase/APLICAR.md).",
            ) from exc
        rows = res.data or []
        total = sum(int(row.get("record_count") or 0) for row in rows)
        regions = {row.get("region") for row in rows if row.get("region")}
        specialties = {row.get("record_type") for row in rows if row.get("record_type")}
        return {
            "total_anonymized_records": total,
            "active_regions": len(regions),
            "specialties_covered": len(specialties),
            "groups": len(rows),
            "k_anonymity_min": 5,
            "rows": rows,
        }

    async def get_epidemiological_trends(
        self, region: str | None, specialty: str | None, period: str
    ) -> list[dict]:
        """Tendências da view, filtradas por região/tipo/período.

        `specialty` aqui é o record_type da view (CHECKIN/EXAM/
        CONSULTATION/TRIAGE); `period` é o mês (YYYY-MM). Sem ruído
        inventado: os números são os agregados reais da view.
        """
        client = self._client()
        try:
            query = client.table("anonymized_health_stats").select("*")
            if region:
                query = query.eq("region", region)
            if specialty:
                query = query.eq("record_type", specialty)
            res = query.execute()
        except Exception as exc:  # noqa: BLE001
            logger.error(f"data-portal: leitura de tendências falhou ({exc}).")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Falha ao ler anonymized_health_stats no Supabase.",
            ) from exc
        rows = res.data or []
        if period:
            rows = [r for r in rows if str(r.get("period", ""))[:7] == period[:7]]
        return [
            {
                "period": row.get("period"),
                "region": row.get("region"),
                "symptom_category": row.get("record_type"),
                "count": row.get("record_count"),
                "avg_risk_score": row.get("avg_risk_score"),
                "median_risk_score": row.get("median_risk_score"),
                "age_group": row.get("age_group"),
            }
            for row in rows
        ]

    async def export_anonymized_dataset(
        self, format: str, region: str | None, k_anonymity: int, epsilon: float,
        requested_by: str | None = None,
    ) -> dict:
        """Cria o job de exportação em data_export_jobs (status queued)."""
        if k_anonymity < 5:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="k_anonymity mínimo é 5 (k-anonimato da view).",
            )
        client = self._client()
        job_id = str(uuid.uuid4())
        try:
            res = (
                client.table("data_export_jobs")
                .insert(
                    {
                        "id": job_id,
                        "format": format,
                        "region": region,
                        "k_anonymity": k_anonymity,
                        "epsilon": epsilon,
                        "status": "queued",
                        "requested_by": requested_by,
                    }
                )
                .execute()
            )
            row = (res.data or [{"id": job_id}])[0]
        except Exception as exc:  # noqa: BLE001
            logger.error(f"data-portal: insert data_export_jobs falhou ({exc}).")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Falha ao criar o job de exportação no Supabase "
                "(aplicar a migração 20261210_etapa5_data_export_jobs.sql).",
            ) from exc
        logger.info(f"data-portal: job de exportação {row['id']} criado (queued).")
        return {
            "status": "queued",
            "job_id": row["id"],
            "format": format,
            "region": region,
            "anonymization": {
                "k_anonymity": k_anonymity,
                "differential_privacy_epsilon": epsilon,
            },
            "note": "Job registrado. O arquivo ainda não existe: o worker "
            "de exportação (Etapa 6+) gera o dataset a partir da view "
            "anonymized_health_stats e atualiza o status do job.",
        }

    async def get_export_job(self, job_id: str) -> dict:
        """Status real de um job de exportação."""
        client = self._client()
        try:
            res = client.table("data_export_jobs").select("*").eq("id", job_id).single().execute()
        except Exception as exc:  # noqa: BLE001
            logger.error(f"data-portal: leitura do job falhou ({exc}).")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Falha ao ler o job de exportação no Supabase.",
            ) from exc
        if not res.data:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job não encontrado.")
        return res.data

    async def log_audit_trail(self, user_id: str, action: str, resource: str):
        """Escreve em audit_log (antes só logava)."""
        client = self._client()
        try:
            client.table("audit_log").insert(
                {"user_id": user_id, "action": action, "resource": resource, "metadata": {}}
            ).execute()
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"data-portal: audit_log falhou ({exc}).")
        return True


def get_data_portal_service(settings: Settings = Depends(get_settings)) -> DataPortalService:
    return DataPortalService(settings)

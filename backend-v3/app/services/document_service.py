"""
Clyro Med v3.0 — redação de PII em documentos clínicos (Etapa 5, B4).

Regras (tabela clinical_documents, Etapa 4):
- O upload preenche `pii_found`, `redaction` e `redacted_paths`.
- Só as páginas redigidas (`redacted_paths`) vão para a IA — nunca o
  original. `get_ai_safe_paths()` levanta erro quando a redação não
  foi aplicada; nenhum chamador deve enviar o original ao modelo.
- O original fica restrito ao dono, ao médico do paciente e ao ADMIN
  (RLS da tabela + políticas de Storage, migração Etapa 5).

Limitação honesta: a redação automática cobre documentos de TEXTO
(.txt/.md/.csv) por regex (CPF, CNPJ, e-mail, telefone, RG, CNS,
CEP). PDF/imagem sem camada de texto NÃO são redigidos
automaticamente — ficam com redaction='nao_aplicada' e pii_found
vazio, e NÃO podem ir para a IA até redação manual/OCR (etapa
posterior). Nenhum valor de PII é devolvido nas respostas: pii_found
traz só {tipo, ocorrências}.
"""
import re
from dataclasses import dataclass, field

# Padrões — só detecção; os valores casados nunca saem do servidor.
PII_PATTERNS: dict[str, re.Pattern] = {
    "cpf": re.compile(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{11}\b"),
    "cnpj": re.compile(r"\b\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}\b|\b\d{14}\b"),
    "email": re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
    "telefone": re.compile(r"\b(?:\+55\s?)?(?:\(?\d{2}\)?\s?)?9?\d{4}-?\d{4}\b"),
    "rg": re.compile(r"\b\d{2}\.\d{3}\.\d{3}-[0-9Xx]\b"),
    "cns": re.compile(r"\b\d{15}\b"),
    "cep": re.compile(r"\b\d{5}-\d{3}\b"),
}

REDACT_LABEL = {
    "cpf": "[CPF REDIGIDO]",
    "cnpj": "[CNPJ REDIGIDO]",
    "email": "[E-MAIL REDIGIDO]",
    "telefone": "[TELEFONE REDIGIDO]",
    "rg": "[RG REDIGIDO]",
    "cns": "[CNS REDIGIDO]",
    "cep": "[CEP REDIGIDO]",
}

TEXT_MIME_TYPES = {"text/plain", "text/markdown", "text/csv"}
TEXT_EXTENSIONS = {".txt", ".md", ".csv"}


@dataclass
class RedactionResult:
    redacted_text: str
    # Só tipo + contagem — nunca os valores encontrados.
    pii_found: list[dict] = field(default_factory=list)
    redaction: str = "nao_aplicada"  # 'aplicada' | 'nao_aplicada'


def redact_text(text: str) -> RedactionResult:
    """Redige PII de um texto e devolve o texto redigido + contagens."""
    pii_found: list[dict] = []
    redacted = text
    for pii_type, pattern in PII_PATTERNS.items():
        matches = pattern.findall(redacted)
        if matches:
            pii_found.append({"type": pii_type, "count": len(matches)})
            redacted = pattern.sub(REDACT_LABEL[pii_type], redacted)
    return RedactionResult(
        redacted_text=redacted,
        pii_found=pii_found,
        redaction="aplicada",
    )


def is_redactable(filename: str, mime_type: str) -> bool:
    """True só para documentos de texto (redação automática possível)."""
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    return mime_type in TEXT_MIME_TYPES or ext in TEXT_EXTENSIONS


def get_ai_safe_paths(document: dict) -> list[str]:
    """Caminhos que podem ir para a IA: só os redigidos.

    Levanta ValueError quando a redação não foi aplicada — o original
    (storage_path) nunca é devolvido por aqui.
    """
    if document.get("redaction") != "aplicada" or not document.get("redacted_paths"):
        raise ValueError(
            "Documento sem redação aplicada: a versão original não pode "
            "ser enviada à IA. Aguarde a redação (manual/OCR)."
        )
    return list(document["redacted_paths"])

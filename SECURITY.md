# Política de Segurança — Clyro Med v3.0

Este documento descreve as políticas de segurança, padrões arquiteturais e práticas de proteção de dados que norteiam o desenvolvimento da plataforma Clyro Med (Web e Mobile App). Como lidamos com Dados Sensíveis de Saúde (PHI), a conformidade e a segurança "by-design" são inegociáveis.

## 1. Padrões OWASP Adotados

A arquitetura do Clyro Med foi construída tendo em vista os principais frameworks globais de segurança:

### 1.1 OWASP MASVS (Mobile Application Security Verification Standard)
Como a plataforma visa primariamente a experiência Mobile (via web responsiva e React Native/Expo), seguimos rigorosamente o MASVS:
*   **MASVS-STORAGE:** Dados biométricos e tokens NUNCA são cacheados em plain text no storage do dispositivo. Utilizamos Secure Enclave/Keystore (ex: `expo-secure-store`).
*   **MASVS-NETWORK:** Todo tráfego, sem exceção, exige TLS 1.3 com Certificate Pinning em rotas críticas (como envio da biometria facial).
*   **MASVS-AUTH:** Tokens JWT expiram em curto prazo (15m) suportados por *Refresh Tokens* opacos e rotativos.

### 1.2 OWASP ASVS (Application Security Verification Standard)
Para o Backend (FastAPI) e Frontend Web (Next.js):
*   **ASVS V2 (Authentication):** Implementação de OAuth2 rigoroso via Supabase Auth.
*   **ASVS V5 (Validation):** Input estritamente tipado via **Pydantic v2** (Python) e **Zod** (TypeScript).

### 1.3 OWASP CSVS (Container Security Verification Standard)
Para a infraestrutura em nuvem:
*   As imagens Docker do Backend FastAPI rodam como usuário *non-root*.
*   Filesystem do container montado como `read-only`.
*   Scans contínuos de imagem usando Trivy antes do deploy na esteira CI/CD.

### 1.4 OWASP Top 10 (Mitigações)
1.  **Broken Access Control:** Prevenido via Supabase Row-Level Security (RLS) policies.
2.  **Cryptographic Failures:** Uso exclusivo de algoritmos fortes (AES-256) e simulação Quântica (QRNG) para keys.
3.  **Injection:** Extinto através do uso de SQLAlchemy ORM no Python e parâmetros seguros no Next.js Server Actions.

## 2. Vulnerabilidades Conhecidas da Stack (CVEs em radar)

Nossa stack moderna exige monitoramento constante contra as seguintes ameaças históricas/potenciais:
*   **Node.js / Next.js (ReDoS & Prototype Pollution):** Monitoramos ativamente bibliotecas de parse de JSON e regex via `npm audit`.
*   **FastAPI / Starlette:** Atenção a headers malformados ou ataques de "Slowloris" (mitigados com Uvicorn + Nginx/Traefik com timeouts estritos).
*   **Pydantic / Ptr:** Atualizações constantes para evitar bypass de validações relatados em CVEs antigas da v1.
*   **PostgreSQL / pgvector:** Prevenção contra injeção em queries de busca vetorial; sempre usamos a API do Supabase RPC (Stored Procedures) ao invés de concatenação manual.

## 3. Conformidade Legal e Privacidade
*   **LGPD (Lei 13.709):** Anonimização K-Anonymity e Differential Privacy nos dados exportados para o Portal B2G.
*   **Auditoria:** Toda ação destrutiva ou de acesso a PHI é registrada na tabela `audit_log` via triggers imutáveis do PostgreSQL.

## 4. Reporte de Vulnerabilidades
Se encontrar uma falha de segurança, não abra uma issue pública. Envie os detalhes para a equipe interna de SecOps do Clyro Labs.

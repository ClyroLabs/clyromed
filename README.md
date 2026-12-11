# Clyro Med — plataforma unificada (repositório limpo)

Repositório limpo criado na **Etapa 2 (higiene)** do plano de unificação
Clyro Med + Inteldoc + Lyro (10/12/2026). Nenhuma feature nova foi
implementada aqui — só organização, remoção de duplicata e de segredos, e
documentação. Ver `ETAPA2.md` para o relatório completo e o documento de
análise (na pasta da meta) para o plano.

## Decisões do Bruno já registradas (10/12/2026)

- Esqueleto: **Next.js** (`frontend/`) — o Angular é doador de componentes.
- Supabase ativo confirmado; Vercel `"clyromed"` existe, mas o deploy está
  **desligado** (novo deploy na Etapa 9).
- `backend/` Flask: **fundir com o Lyro na Etapa 6**.
- Visual: manter o tema escuro **"Cyber Neural"**.
- Segredos: **não rotacionar agora** — ver `SEGREDOS.md` (manual passo a passo).
- Diretor Técnico/CRM e dados sintéticos: confirmados.
- Novo requisito: **middleware e guardrails** (dados sensíveis) —
  implementação nas etapas de governança/API; ver `ETAPA2.md`.

## Estrutura

| Pasta/arquivo | O quê | Estado (Etapa 1) |
|---|---|---|
| `frontend/` | Next.js 16 (esqueleto único) | SCAFFOLD — 16 rotas vazias; Etapa 3 reconstrói |
| `angular/` | Angular 21 (cópia atual, a aninhada) | UI completa com dados mock; doador de componentes |
| `backend-v3/` | FastAPI + LangGraph `clinical_graph` + VibeShield | PARCIAL — não sobe sem o pacote `endpoints/` |
| `backend/` | Bot WhatsApp Flask (Z-API + GPT-4o) | Funcional — fundir com o Lyro (Etapa 6) |
| `intelscandoc/` | Módulo de governança (guardrails, FSM, SLA, RLS) | REAL — a portar na Etapa 4 |
| `mobile-flutter/` | App Flutter | CONGELADO (esboço) |
| `supabase/` | `schema.sql` (312 linhas, tabelas + RLS + pgvector) | REAL — validar/aplicar na Etapa 3 |
| `docker-compose.yml` | backend-v3 + frontend | Referência local |
| `SEGREDOS.md` | Manual de rotação de segredos (sem valores) | Ler antes de qualquer deploy |
| `AGENT-CORE.md` | VibeShield ASOC — onde estão os arquivos | Referência |
| `ETAPA2.md` | Relatório da Etapa 2 | — |

## Começo rápido (local, sem dados reais)

1. Copie o `.env.example` de cada serviço para `.env.local` e preencha
   (nunca commite).
2. Instale as dependências de cada serviço separadamente (npm/pip/bun).
3. Leia `ETAPA2.md` antes de mexer — há pendências que impedem subir o
   stack (pacote `endpoints/`, imports quebrados, schema).

## Regras

- Nenhum segredo neste repositório. Nenhum `.env` commitado.
- Não reescrever histórico: o módulo intelscandoc veio de um projeto
  conectado ao Lovable (ver `intelscandoc/AGENTS.md`).
- Nada de dado real de saúde em ambiente de teste — só dados
  sintéticos/anonimizados.

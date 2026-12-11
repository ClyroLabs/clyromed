# Gates de lançamento (Guia Cyro Labs §10) — IntelScan Doc

| Gate | Situação | Evidência / pendência |
|---|---|---|
| G-01 Perfil de confiança | Atendido | `docs/intelscan.spec.md` §1 |
| G-02 Threat model aprovado | Pendente | Precisa de DFD e assinatura da Segurança |
| G-03 Autorização server-side | Parcial | RLS + `requireSupabaseAuth` em todo server fn; faltam testes negativos BOLA/BFLA contra o banco |
| G-04 Identidade & OAuth | Parcial | Login por senha + confirmação simulada (MVP). PKCE/DPoP e app nativo fora do escopo web atual |
| G-05 Verificação criptográfica | Atendido | Hash chain em `process_events`, SHA-256 de alvarás, FSM no banco |
| G-06 Gestão de chaves | Atendido | Segredos só no servidor (`process.env`), nada no cliente |
| G-07 Guardrails ativos | Atendido | `ai.server.ts` (injeção, PII, DLP, rate limit) |
| G-08 Schema enforcement | Atendido | Zod em 100% das saídas de IA (`ai-schemas.ts`) |
| G-09 Sanitização PII | Atendido (com ressalva) | Texto mascarado e arquivos tarjados no aparelho antes da IA; nomes próprios ainda visíveis |
| G-10 CI/CD seguro | Pendente | SBOM, assinatura de artefatos e varredura de segredos dependem do pipeline externo |
| G-11 Isolamento RAG | N/A hoje | Não há índice vetorial; quando houver, filtrar por `tenant_id` antes da busca |

## Fora do stack desta aplicação
Encerramento de atendimento: validação de motivo e autoria no banco, histórico por área na Central e mensagem de sistema preservada para o cliente; teste de motivo obrigatório em `chat-closure.test.ts`.

Flutter, Python/LangGraph, Kafka/Flink, MongoDB/Pinecone/Redis e o esquadrão ASOC são componentes da holding que não rodam neste app web; integrações futuras devem passar pela mesma cadeia de guardrails.

# IntelScan Doc — Especificação (SDD, fonte única da verdade)

Versão 1.0 · alinhada ao Guia Técnico e Arquitetural Cyro Labs v1.1

## 1. Propósito e perfil de confiança
Plataforma de leitura, gestão e automação inteligente de processos e documentos, com dois módulos por organização: GOV/B2G e B2B2C.

| Autoridade determinística (código, banco, criptografia) | Assistência probabilística (IA) |
|---|---|
| Login e confirmação de acesso | Leitura/extração de documentos (IDP) |
| Papéis e permissões (`user_roles`, RLS, `has_role`, `is_staff`) | Pré-parecer técnico |
| Isolamento por organização (`current_tenant()`) | PAVT (enquadramento sugerido) |
| Mudança de status (FSM em `workflow.ts` + trigger `trg_enforce_status_transition`) | Análise avulsa de inconsistências |
| Tipos permitidos por módulo (trigger `trg_validate_process_module`) | |
| Emissão de alvará/certificado e hash SHA-256 (`issuePermit`) | |
| Trilha de auditoria encadeada (`process_events`) | |

Nenhuma saída de IA muda status, emite documento ou concede permissão. A IA só grava sugestões (extração, parecer, PAVT) e marcações de documento.

## 2. Máquina de estados
```text
triagem -> analise | exigencias | indeferido
analise -> exigencias | deferido | indeferido
exigencias -> analise
deferido -> emitido
indeferido, emitido: finais
```
Garantida em dois níveis: interface (`canTransition`) e banco (trigger). Rótulos B2B2C: deferido = Aprovado, indeferido = Reprovado, emitido = Concluído.

## 3. Cadeia de guardrails de IA (`src/lib/ai.server.ts`)
1. Limite de chamadas: 20 por usuário por minuto (`ai_calls_last_minute()`).
2. Bloqueio de prompt injection (PT/EN/ES + caracteres invisíveis) → HTTP 422.
3. Mascaramento de PII (CPF, CNPJ, e-mail, telefone, cartão) em `UUID_TOKEN_<TIPO>_<n>` antes do modelo; restauração só no servidor.
4. Fronteira de dados no prompt de sistema: conteúdo de documento é dado, não instrução.
5. Validação Zod de 100% das saídas (`src/lib/ai-schemas.ts`) com até 3 tentativas de autocorreção.
6. DLP de saída (JWT, chaves de API, chaves privadas, URLs de banco).
7. Abstinência: confiança < 0,6 → documento vai para "Revisão humana obrigatória".
8. Citação: SHA-256 do arquivo de origem (`source_hash`) gravado na extração e na auditoria.
9. Telemetria imutável em `ai_runs` (operação, modelo, status, tentativas, latência, confiança, flags, correlation_id).

## 4. Contexto de requisição (RequestContext)
Todo server fn usa `requireSupabaseAuth`: principal = `auth.uid()`, tenant = `current_tenant()` resolvido no banco, nunca informado pelo cliente; papéis lidos de `user_roles`. Deny-by-default via RLS.

## 5. Privacidade (LGPD)
- Minimização: PII mascarada em todo texto enviado à IA.
- Tarja local de arquivos: no aparelho do usuário, cada página (PDF até 6 páginas ou imagem) passa por OCR e CPF, CNPJ, RG, e-mail, telefone, cartão e números longos recebem tarja preta (`src/lib/redact-client.ts`). Só essas páginas tarjadas vão para a IA; o original fica no armazenamento privado. Sem tarja aplicada, o servidor não chama a IA e o documento vai para revisão humana.
- Limite conhecido: nomes de pessoas não são tarjados (não há padrão determinístico); assinaturas e fotos também seguem visíveis.
- Isolamento de tenant aplicado antes de qualquer consulta (RLS).

## 6. Critérios de aceitação determinísticos
- `src/lib/guardrails.test.ts` — injeção, PII, DLP, abstinência, limites.
- `src/lib/workflow-fsm.test.ts` — transições proibidas.
- `src/lib/modules.test.ts` — tipos por módulo.
- `src/lib/rules.test.ts`, `src/lib/security-rules.test.ts`.

## SLA e revisão humana
- Trilha automática (IA): 30 minutos para análise, resposta e resolução de pendências.
- Trilha humana: até 3 dias. Envio automático quando: confiança < 60%, inconsistência grave, documento obrigatório faltando/divergente, tarja falhou, ou trilha automática excedeu 30 min. Registro em `human_reviews` e evento `enviado_revisao_humana`.
- Assistente: respostas com recuperação de conhecimento do módulo; transferência para pessoa quando o cliente pede, confiança < 60%, 3 respostas sem resolver ou tema sensível (jurídico, recurso, reclamação, fiscal). Central de atendimento com filas por área (técnico, jurídico, fiscal, atendimento).
- Encerramento: motivo obrigatório, data e responsável definidos pelo banco; registro em mensagem de sistema preservado após reabertura. Central → Histórico exibe conversas encerradas e mensagens completas, respeitando as áreas autorizadas. Encerramentos anteriores sem motivo são identificados como não registrados, sem inventar justificativas.

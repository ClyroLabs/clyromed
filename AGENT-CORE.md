# Agent Core — VibeShield AI (ASOC)

## O que é

O Agent Core é o **VibeShield AI**, um esquadrão de 5 agentes de segurança
que forma um ASOC (Autonomous Security Operations Center). É a **camada de
segurança e operações** da plataforma — **NÃO é o orquestrador clínico**
(o agente clínico é o `clinical_graph` do `backend-v3`).

## Arquivos — NÃO copiados para este repositório

Os 8 arquivos ficam nos caminhos de upload, em `~/workspace/user/files/`:

- `Agente_Sentinela_-_Cognitive_WAF__Monitoramento_de_Borda.txt`
- `Agente_Ca_ador_-_UEBA___Threat_Hunting_Interno.txt`
- `Agente_Arquiteto_Hardening_Din_mico___DSPM.txt`
- `Agente_Executor_SOAR_-_Resposta_T_tica.txt`
- `Agente_Comandante_-_CISO_Dashboard___CTI.txt`
- `Documenta__o_Mestre__VibeShield_AI_-_Esquadr_o_Ag_ntico_ASOC.md`
- `Instru__es_de_instala__o.txt`
- `setup_vibeshield_agents.sh.sh`

O script de setup e as instruções de instalação **NÃO foram executados**.
Não executar sem decisão do Bruno.

## Os 5 agentes

| Agente | Papel |
|---|---|
| Sentinela | WAF cognitivo / monitoramento de borda |
| Caçador | UEBA / threat hunting interno |
| Arquiteto | Hardening dinâmico / DSPM |
| Executor | SOAR / resposta tática |
| Comandante | CISO dashboard / CTI |

## Mapeamento com o código (`backend-v3/app/security/vibeshield/`)

| Agente | Arquivo `.py` | Estado (Etapa 1) |
|---|---|---|
| Sentinela | `sentinel.py` | REAL — middleware WAF |
| Comandante | `commander.py` | PARCIAL — router real, payload fictício |
| Caçador | `hunter.py` | SCAFFOLD — detecção simulada |
| Executor | `executor.py` | SCAFFOLD — nenhuma ação real |
| Arquiteto | — | **SEM ARQUIVO — não implementado** |

## Onde vai morar na plataforma unificada

Camada transversal de segurança: middleware (Sentinela) + endpoints
`/security` (Comandante) + trilhas de auditoria. Os prompts dos agentes são
as especificações; a implementação em código é trabalho das etapas de
governança/API (Etapas 4 e 5) — e o Arquiteto precisa ser criado do zero.
Ver `ETAPA2.md` (requisito de middleware e guardrails do Bruno, 10/12/2026).

# backend/ — bot de WhatsApp Flask (Z-API + GPT-4o)

## Status — MANTER

**Decisão do Bruno (10/12/2026): fundir com o Lyro na Etapa 6, no que for
possível e funcional, sem conflitar. NÃO apagar. NÃO fundir agora** — a fusão
é trabalho da Etapa 6, não da Etapa 2.

## O que é

Bot de WhatsApp completo e funcional em Flask (`app.py`, 242 linhas) +
`simulate.py` (teste em terminal, com mock da OpenAI):

- Webhook Z-API (`GET/POST /webhook`), sessões em memória
- Consentimento LGPD antes de atender
- System prompt com as regras da Lei 14.510/22 (nunca diagnosticar;
  emergências → pronto-socorro)
- Function calling OpenAI GPT-4o (`check_availability` — mock com horários
  fixos 09:00 / 10:30 / 14:15 / 16:00)

É um **segundo canal de WhatsApp, paralelo ao Lyro** (Render / Meta Cloud
API). A Etapa 6 decide o que aproveitar de cada um (ex.: consentimento LGPD
e function calling do Flask; máquina de estados e protocolos do Lyro).

## Ambiente

Ver `.env.example`: `OPENAI_API_KEY`, `ZAPI_INSTANCE_ID`, `ZAPI_TOKEN`,
`ZAPI_CLIENT_TOKEN`, `PORT=5000`. Nenhum `.env` real fica neste repositório
(ver `SEGREDOS.md` na raiz).

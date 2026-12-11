# Guardrails de Desenvolvimento — Clyro Med

Este arquivo define as regras de ouro inquebráveis para escrever código no repositório do Clyro Med. Agentes de IA e desenvolvedores humanos devem seguir estas restrições estritamente.

## 1. Regras Globais
- NENHUMA chave de API, segredo ou senha deve ser "hardcoded". Utilize sempre variáveis de ambiente (`os.getenv()` no Python ou `process.env` no Node).
- Qualquer modificação no banco de dados DEVE passar por Migrations (Alembic para Python ou Supabase CLI migrations). Nunca altere o schema diretamente em produção.

## 2. Frontend & Mobile (Next.js & React Native)
### 2.1 TypeScript Strict
- Uso proibido da tipagem `any`. Utilize `unknown` com asserção posterior se estritamente necessário.
- Toda interface de props de componentes deve ser explicitamente definida.

### 2.2 Zod Validation
- Todo input do usuário, query string ou payload de Server Action deve ser validado com um schema `zod`. Nenhuma exceção.

### 2.3 React & Next.js Rules
- **NÃO utilize Class Components.** O projeto é 100% Funcional com Hooks.
- Use `use client` apenas nas "folhas" da árvore de componentes (onde hooks de estado e DOM APIs são necessários). Páginas principais devem ser Server Components por padrão.
- Chaves sensíveis de ambiente NUNCA podem ter o prefixo `NEXT_PUBLIC_` ou `EXPO_PUBLIC_`.

## 3. Backend (Python / FastAPI)
### 3.1 Pydantic & FastAPI
- Todos os endpoints devem ter o `response_model` estritamente definido. Não retorne dicionários arbitrários.
- Funções de injeção de dependência (`Depends`) devem ser utilizadas para acesso a banco de dados e controle de escopo (ex: `get_db()`).

### 3.2 SQL & ORM
- **Proibido uso de concatenação de strings para SQL** (ex: `f"SELECT * FROM users WHERE id = {user_id}"`). 
- Risco máximo de SQL Injection. Use exclusivamente os métodos do ORM (SQLAlchemy) ou parâmetros na SDK do Supabase.

### 3.3 Regra das "20 Linhas"
- Como descrito nas regras de workspace, mantenha as funções curtas (idealmente menos de 20 linhas). Se uma função de pipeline preditiva ou endpoint passar disso, extraia a lógica para serviços (`/app/services/`).

## 4. IA & Integrações (Gemini)
- Quando interagir com LLMs (ex: `google-generativeai`), as instruções do Prompt (`System Instructions`) devem IMPEDIR que a IA forneça "certezas diagnósticas". 
- Sempre inclua *Medical Disclaimers*. O output da IA serve apenas para triagem ou apoio informativo.

## 5. Review & Deploy
- Todo código deve passar no linting (`eslint`, `ruff`/`flake8`).
- A branch `main` é bloqueada. Deploys acontecem automaticamente via Vercel (Front) e Railway/Render (Back) a partir de merges aprovados da `dev`.

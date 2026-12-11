# System Instructions & Workspace Guidelines

## Overview
This file serves as the definitive guideline for any AI assistant (Claude, Cursor, Antigravity, etc.) interacting with the **Clyro Med v3.0** repository.

Before proposing architectural changes or executing code generation, you **MUST** read and adhere to the rules outlined in:
1. `SECURITY.md`: Contains security posture, OWASP standards (ASVS, MASVS, CSVS, Top 10), and known CVEs to avoid.
2. `GUARDRAILS.md`: Contains strict development rules for TypeScript (Next.js/React Native) and Python (FastAPI).

## AI Agent Directives
1. **Security-First Generation:** Never generate code that uses string concatenation for SQL queries. Always validate inputs using `zod` in TypeScript or `pydantic` in Python. 
2. **Mobile First & MSVS:** Clyro Med is highly mobile-oriented. Always consider the **OWASP MASVS** principles when handling biometric data, local storage, or network interactions in React Native/Expo code.
3. **No Placeholders for Secrets:** Never place actual credentials, API keys, or secrets into the codebase. Use `.env.example` to document required variables.
4. **Medical AI Disclaimers:** When writing prompts for Gemini 1.5 Pro/Flash integrations, always enforce outputs that act as "triage/educational" only, avoiding definitive medical diagnoses to comply with health regulations.
5. **Phase Tracking:** Check `artifacts/task.md` or `.antigravity/task.md` to see the current completion state of the project before starting new implementations.
6. **Code Style:** Functional components only in React. Type hints mandatory in Python. Keep functions under 20 lines where feasible.

By acknowledging these guidelines, you guarantee that generated solutions remain performant, safe, and aligned with Clyro Labs' military-grade security architecture.

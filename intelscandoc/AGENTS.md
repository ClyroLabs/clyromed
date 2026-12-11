<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Profile presentation is normalized in session helpers; use the saved profile name for greetings and replace only missing/demo tenant labels in the UI. Why: consistent personalization without altering organization records or authorization.
- Multi-tenant: every domain table carries `tenant_id` and RLS uses `current_tenant()` + `has_role()`/`is_staff()`; roles live only in `user_roles`. Why: municipal data isolation.
- `process_events` is append-only with a SHA-256 hash chain set by trigger; never update/delete it. Why: immutable audit trail.
- Status changes go through `src/lib/workflow.ts` transitions; SLA deadlines are set by DB trigger from `stage_slas`. Why: single source of truth for flow rules.
- IDP uses the spec's master system prompt (`IDP_SYSTEM_PROMPT`) and stores its JSON (status_documento, dados_extraidos, analise_de_conformidade, acoes_recomendadas) in `documents.extraction` alongside legacy metrics; images are binarized client-side (`src/lib/image-preprocess.ts`) and the original is kept in storage. Why: deterministic extraction per spec.
- `process_events.ip` is filled by trigger `trg_aa_event_ip` from request headers, outside the hash chain. Why: audit origin without breaking existing hashes.
- AI calls (IDP, pre-parecer, PAVT) live in `src/lib/intel.functions.ts` and use `src/lib/ai.server.ts` (Responses API, streamed, strict JSON schema). Why: keep keys and prompts server-side.
- Spatial analysis runs in Postgres (PostGIS functions `analyze_lot`, `import_geojson_layer`); Leaflet map is lazy-loaded client-only. Why: SSR safety and accurate geometry math.
- External gov integrations are mocked in `src/lib/integrations-mock.ts` behind stable signatures. Why: swap for real APIs later.
- Permit PDFs are generated client-side (pdf-lib + qrcode); the hash is computed server-side in `issuePermit`. Public validation uses the `validate_permit` RPC.
- Login check (MVP): after password sign-in the `_authenticated` gate only requires a simulated code/fingerprint/face confirmation stored per tab in sessionStorage (`src/lib/login-check.ts`); the identity/liveness/passkey stack in `security.functions.ts` stays in code but is not enforced. Why: strong auth activation deferred past MVP.
- `src/server.ts` installs an inline Reflect metadata polyfill (`src/lib/reflect-polyfill.ts`) before loading the server entry. Why: tsyringe (via WebAuthn lib) crashes the published worker otherwise; the npm polyfill gets bundled after it.
- Module per tenant: `tenants.module` (`gov` | `b2b2c`) decides which process types, roles and menu items a tenant sees (`src/lib/modules.ts`); trigger `trg_validate_process_module` blocks inserting a type from the other module. The Caixa module is deprecated (data kept, hidden from UI). Why: one platform serving government and business clients.
- Every AI call goes through `aiJson` in `src/lib/ai.server.ts`, which requires a `guard` (RLS client, operation, Zod schema from `src/lib/ai-schemas.ts`) and runs rate limit, injection block, PII masking, schema self-healing, output DLP, abstention and `ai_runs` telemetry (rules in `src/lib/guardrails.ts`). Why: Cyro Labs guide §8 — AI is advisory, never authoritative.
- `docs/intelscan.spec.md` is the spec source of truth and `docs/launch-gates.md` tracks G-01..G-11; update both when architecture changes. Why: SDD mandated by the engineering guide.
- Status transitions are also enforced by DB trigger `trg_enforce_status_transition`, which must mirror `TRANSITIONS` in `src/lib/workflow.ts`. Why: deterministic authority server-side.
- Files reach the AI only as on-device redacted PNG pages (`src/lib/redact-client.ts`, OCR + `findPiiSpans`); `analyzeDocument` refuses to call the AI unless `documents.redaction = 'aplicada'`, and `inspectDocument` accepts only page images. Why: LGPD minimization — originals never leave private storage to the model.
- SLA tracks: `processes.sla_track` (`auto`|`humano`) drives the deadline in trigger `set_stage_deadline`; pure rules (durations, when to send to a person, chat hand-off) live in `src/lib/review-rules.ts` and must stay mirrored by the trigger and `escalate_overdue_auto()`. A status change returns the process to `auto` and resolves open `human_reviews`. Why: one source for SLA and review rules.
- Assistant: `src/lib/chat.functions.ts` answers with retrieval from `src/lib/knowledge.ts` (built from platform rules, filtered by tenant module) through `aiJson`; AI/system messages and hand-offs are written with the admin client after verifying thread ownership, while team replies go through RLS gated by `can_serve_area()`. Why: clients cannot forge AI messages; teams see only their area.
- Chat closures are validated and stamped by `trg_record_chat_closure`, with an immutable system message per closure and latest closure fields on the thread. Why: reasons survive reopening and both client and team can read the record.

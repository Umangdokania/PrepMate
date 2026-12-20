# Architecture

## Request and data flow

The browser loads a code-split React application served by the same Node.js process as the versioned REST API. The HTTP adapter caps request bodies, serves compiled assets, applies security headers, and delegates API requests to a standard Request/Response handler. Each user-specific operation authenticates a server session. Mutations additionally validate the origin and request body.

The shared UI primitives, CSS variables, accessible labels and reduced-motion styles live in `apps/web`. The React client and TypeScript backend use esbuild. This initial implementation uses direct parameterized SQL and checked-in migrations. PGlite and PostgreSQL share a transaction interface. A production database advisory lock serializes schema changes across replicas.

| Directory | Responsibility |
| --- | --- |
| apps/api | Credentials, identity, request validation, authorization, interview transaction boundaries, document import, practice dispatch, usage and administration |
| apps/web | Candidate and admin routes, charts, editor, device controls, forms and responsive design system |
| packages/ai | Provider transports, structured prompt contracts, encryption key loading and cost estimates |
| packages/interview-engine | Question allocation, knowledge bank, report aggregation and revision intervals |
| packages/evaluation | Role-weighted readiness and minimum evidence requirements |
| packages/database | SQL migrations, company seed and database adapter |
| workers | Isolated SQL execution and bounded DOCX extraction |
| tests | Unit, integration, DOM and browser journeys |

## Relational model

| Entities | Relationships and invariants |
| --- | --- |
| users, sessions, auth_flows | Local password verifier or unique hosted identity. Session tokens are hashed in storage. OAuth verifier records expire. |
| profiles, documents, preferences | Each row belongs to one candidate. Reviewed document text and structured extraction stay separate. |
| companies | Public employer catalog. Sourced summaries carry a URL and verification date. |
| ai_connections, consents, provider_flows | One active provider per candidate. Keys bind to user and provider through authenticated encryption. |
| ai_dispatch, usage_records, limits | Dispatch receipts, reservations, provider-reported usage and per-window rate limits. A transaction locks the user's budget before inference. |
| interviews, turns, evidence | Session configuration, durable current question and append-only completed turns. The database enforces a unique request ID per session and a unique evidence row per assessed turn. |
| submissions | Candidate-owned practical results. Optional interview references attribute technical evidence to a specific session. |
| lessons, quiz_attempts | One lesson per assessed concept per interview. Quiz completion and revision dates are independent of interview evidence. |
| mentor_messages, feedback, app_settings, audit_log | Candidate-owned tutoring, support messages, global call entitlement and audited administrative updates. |

Configuration, reviewed extraction, typed lesson content, rubric results and reports use JSONB where their shapes vary by task. Core ownership, membership, evidence links, usage, and uniqueness remain relational. SQL migrations are ordered by version and recorded in `schema_versions`.

## Interview lifecycle

Setup holds draft configuration in the browser. Starting creates an active interview and saves its first question. Each answer is checked against the current question ID. AI calls run outside interview row locks. A final transaction validates the session state again and commits the answer and next question together. Paused sessions retain their current question. Completion generates the report, writes evidence and schedules lessons in one transaction. Duplicate turns and repeated completion requests preserve a single committed result.

## Deployment boundaries

Production runs the web/API process, PostgreSQL and an internal SQL service. Judge0 runs separately under operator-managed isolation. The app never evaluates candidate source code. The SQL service spawns a fresh resource-limited process per execution. Hosted authentication, AI generation, KMS and the code runner have separate operator-configured endpoints. A PostgreSQL-backed worker claims opt-in weak-topic lessons with row locks. A generation lease prevents concurrent processing. Ambiguous or expired attempts require candidate-authorized recovery. Other inference and document processing use bounded request handlers. Token-level streaming remains pending.

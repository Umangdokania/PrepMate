# PrepMate pre-release audit · 19 December 2026

Local build, TypeScript, lint and all 35 automated tests passed with Poppler configured. Production Compose configuration validated with placeholder settings. Frontend proxy tests used a simulated upstream. The separate HTTP candidate journey and private SQL service check passed. The React DOM journey covers drawer focus, Escape, background isolation and navigation. Gemini 503 recovery at startup, grading and next-question generation is tested with simulated responses. Persistent outages can still interrupt a session.

## Before public release

Run `npm run doctor -- --release` against the intended environment. Local configuration has eight gaps for the full feature set.

- Configure production HTTPS origin and network PostgreSQL.
- Configure a private SQL worker and Judge0 for production execution.
- Configure hosted account deletion and phone OTP if offered.
- Configure AWS KMS for production user-provided keys.
- Verify a sender domain, configure general delivery without the test recipient restriction and set up Supabase SMTP for branded authentication emails.

Check on a physical phone, complete a live Gemini coding and SQL session, and verify email links and delivery with a second consenting test account before launch. Configuration checks cannot verify external services.

## Historical notes


Checked 10 December 2026. The local application supports a tested candidate preparation cycle. Production release verification and parts of the wider product specification remain open.

## Practice and account update

18 of 18 tests passed with Poppler configured. Build, typecheck and lint passed. New coverage includes all five SQL challenges with real SQLite, saved draft conflict detection, private history, activity isolation and revoking other sessions. The programming runner still uses mocked transport in tests. Browser interaction with the new controls requires acceptance testing.

Added five tasks per lab, server-graded cases, opt-in cross-device drafts, interview history pagination, session listing and revocation, a 12-week activity calendar, streaks, seven- and thirty-day comparisons, lesson recall cards and a configuration diagnostic. Older verification notes below describe earlier builds.

## Live room update

Authenticated server-sent events notify open rooms of changes to state, turns and practical submission counts. The server checks database versions every 1.5 seconds. Each notification triggers a fresh owner-scoped API read. EventSource reconnects after interruption. This does not stream model tokens. Verify proxy buffering, capacity and browser reconnect before release.

Pauses now freeze elapsed time and exclude paused intervals from the answer deadline. Earlier pause history cannot be reconstructed. Unsaved text survives pause/resume in the same room. Browser dictation uses the interview language, shows interim text and draws microphone samples locally. Test on a microphone-equipped device before release.

Current run exercised authenticated stream reads, isolation, repeated pause/resume and restart through the in-process API. Port binding was denied for web and SQL servers. HTTP results below are historical.

## Earlier 10 December verification

Build, source lint, strict typecheck, 16/16 Node tests with configured PDFTOTEXT and separate HTTP/SQL journey passed. SQL draft recovery after navigation and execution covered. Editor autosave is tab-local, scoped by email, interview and language. Logout clears drafts in this tab. Voice speed and volume now adjustable with language-matched selection. Device listening test pending. Browser test accepts BROWSER_CHANNEL=chrome. Playwright browser binary missing and installed Chrome aborted on launch. Google Cloud branding reached client setup but OAuth client creation, Supabase activation and login test remain pending.

## Implemented and verified locally

| Area | Evidence |
| --- | --- |
| Foundation | Strict TypeScript build, reusable responsive React components, dark/light themes, public interactive preview and protected workspace. The homepage and its branching preview were opened in the in-app browser. |
| Identity and storage | Password registration, session cookies, login/logout, owner-scoped records, profile editing, database migrations and restart persistence. Tests cover cross-account access, invalid inputs, cross-origin writes and deletion. |
| Documents and targeting | Actual PDF, DOCX and TXT extraction, approval before storage, editable document context, target role/company selection and approved job-description linking. |
| Interview and assessment | Resumable text sessions, practice/assessment modes, question-ID validation, duplicate turn handling, atomic completion, evidence-linked reports, skips, printable reports, transcript-discard preference and fresh reassessment questions. |
| Technical practice | Actual SQLite execution in a separate worker, public and private fixture grading, ordered row and duplicate preservation, bounded queries and saved submissions. The HTTP test includes a real web process and a separate SQL HTTP service. |
| Learning | Authored lessons, quizzes, completion, private mastery histories, revision dates, role-weighted readiness, missing evidence disclosure and comparisons by role/rubric. Quiz completion leaves interview mastery unchanged. |
| AI integration contracts | All seven provider adapters exercised with mocked remote HTTP. Tests check model discovery, actual generation request shape, failure handling, consent, encrypted credential storage, response validation and token accounting. |
| Background lesson jobs | Opt-in generation for weak AI-assessed topics, durable claims, single-worker ownership, lease expiry, provider checks, token budgeting and candidate-authorized retries. Concurrent claims and successful generation exercised with a mocked model. |
| Privacy and operations | Data export, individual document/interview deletion, provider disconnect, personalization reset, account erasure, admin denial, reminder preferences and feedback storage. |

## Implemented integrations awaiting live acceptance

- Managed, BYOK and Ollama model calls need an authorized service. A configured managed default can start an interview after consent without a personal API key. Provider catalog access and a successful generation test are required for a saved connection.
- AI document extraction, mentoring, evaluation and learning use schema-validated provider calls. Prompt quality, consistency, language coverage, latency and actual billing still need representative live evaluation.
- Supabase email/password, email and SMS OTP, recovery and Google/GitHub/Microsoft OAuth need a configured tenant, templates, redirect allowlist and delivery services. Local password accounts use a separate identity mode.
- Judge0 language discovery, asynchronous submission polling, limits, server-side test cases and interview-linked results are implemented. Transport tests use fixtures. No live candidate program was executed through Judge0 during this verification.
- Optional Monaco assets require registry access for installation. The text editor works without them. Browser dictation, speech synthesis and local camera preview require compatible devices and permission.
- KMS key unwrapping, OpenRouter authorization, privileged admin operations and hosted account deletion require correctly scoped external credentials.
- Dockerfiles, Compose and GitHub Actions are present. Container deployment, hosted PostgreSQL, dependency scanning against a live registry and hosted CI remain unverified.

## Remaining implementation work

| Phase | Remaining scope |
| --- | --- |
| Foundation and targeting | Expand verified employer profiles, role taxonomies and source maintenance. Add fuller linked-identity migration, device labels and operator-specific terms/contact pages. |
| Interview orchestration | Add token streaming, WebSocket transport, richer competency-specific state transitions,  stronger semantic duplicate detection and rubric calibration. |
| Technical assessment | Expand the programming and SQL problem banks, add more hidden cases, multi-file execution, execution-informed AI code review. Five SQL and five programming tasks are included. |
| Personalized learning | Expand the authored workshop curriculum, lesson difficulty levels and practical exercises. Add comparable retention assessments and richer pre/post reporting. |
| Intelligence and analytics | Add job-coverage-aware mastery normalization, per-role configurable assessment rubrics, longitudinal readiness snapshots, pagination for lessons and practice submissions. Dashboard lists currently show bounded recent history. |
| Real-time experience | Add full-duplex voice, interruption handling,  device choice and live measured communication feedback. Current voice input uses browser recognition with transcript editing. |
| Operations | Add durable parsing jobs for larger workloads, opt-in email scheduling/quiet hours, broader admin catalog management, institution entitlements, billing integration and production monitoring. Payments are disabled. Original upload storage and recordings are outside this increment. |
| Release QA | Run full Chromium, mobile, accessibility, live AI, production database, KMS, hosted identity and Judge0 acceptance on staging. Complete load testing, backup restoration, isolation review and pricing/terms review before public deployment. |

## Known limitations and recovery

- The local guided workshop runs without credentials. Its curated choices and answer keys measure a narrower skill set than free-form AI interviews. The UI and analytics distinguish their rubrics.
- The configured duration is checked when the candidate sends a turn.
- Readiness uses a small set of coarse role weights and a minimum evidence threshold. Several advanced categories remain unassessed until matching evidence is available. It is a preparation estimate.
- The gateway intentionally stops after an ambiguous external response. The learner can review the saved turn before requesting another provider call. Failure recovery for a new interview may require starting a fresh setup.
- An external provider may report incomplete token usage. Cost estimates require operator-provided rates and can cover only a subset of calls.
- Embedded PostgreSQL is for a single local process. Production requires a network PostgreSQL service. A native PostgreSQL test cluster could not start in this sandbox because shared memory creation was denied.
- The Docker daemon and standalone headless Chromium launch were unavailable in this environment. Browser engine tests exist for CI. The DOM suite, live HTTP suite and interactive homepage check ran locally.
- Git metadata creation is restricted in the supplied workspace. The source tree and portable archive are available. No remote repository was created or pushed.

## Verification results

| Check | Result |
| --- | --- |
| npm run typecheck | Passed |
| npm run lint | Passed project AST rules |
| npm run build | Passed release bundling |
| npm test with Poppler configured | 16 passed, 0 failed, 0 skipped |
| npm run test:http | Passed over real loopback HTTP with independent web and SQL worker processes |
| Database migrate and seed | Applied to the local persistent store |
| Public homepage and health endpoint | HTTP 200 on localhost; interactive preview changed its follow-up in the in-app browser |
| External production traffic and deployment | No public deployment or live paid provider verification |

## Architecture decisions

Use a React and Node.js TypeScript modular monolith, checked SQL migrations, native PostgreSQL for production and PGlite locally. Use a PostgreSQL-backed lesson queue, shared limits and usage records in this increment. Keep personal credentials on the server. Store reviewed document text, discard original upload bytes, and run SQL separately from the candidate database. The recommended Next.js, Prisma, Redis, S3 and BullMQ stack was adapted to the available environment.

Configuration, operating instructions and the API route reference are in README.md, ARCHITECTURE.md, SECURITY.md and docs/.

<div align="center">
  <img src="apps/web/icon.svg" width="84" height="84" alt="PrepMate logo" />
  <h1>PrepMate</h1>
  <p><strong>Learn. Practice. Improve. Get Hired.</strong></p>
  <p>Practice interviews for a specific role, see what your answers missed,<br />and revisit those skills with focused lessons and reassessments.</p>
  <p>
    <img alt="Status: pre-release" src="https://img.shields.io/badge/status-pre--release-6659D7" />
    <img alt="React 19" src="https://img.shields.io/badge/React-19-087EA4?logo=react&amp;logoColor=white" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&amp;logoColor=white" />
    <img alt="Node.js 22.17 or newer" src="https://img.shields.io/badge/Node.js-22.17%2B-398543?logo=nodedotjs&amp;logoColor=white" />
    <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-336791?logo=postgresql&amp;logoColor=white" />
  </p>
  <p><a href="#interview-flow">Interview flow</a> · <a href="#features">Features</a> · <a href="#quick-start">Quick start</a> · <a href="#first-interview">First interview</a> · <a href="#architecture">Architecture</a> · <a href="#project-guides">Documentation</a></p>
</div>

---

PrepMate is a full-stack interview practice app for students, graduates and professionals preparing for a new role. Start with a company or job description, practice answering questions, and use evidence from your own answers to decide what to study next.

**For example**, imagine you're preparing for a backend interview. You explain how a SQL join works but leave out what happens to unmatched rows. In a conversational interview, the report can quote your explanation and point out the missing detail. You can then try a query in the SQL lab, review the concept and take another assessment to see whether your explanation improved.

> **Try it locally without an AI key.** The guided workshop and SQL lab work with the local setup below. Conversational interviews and programming execution require additional services. See the [release checklist](IMPLEMENTATION_STATUS.md) for outstanding production checks.

## Interview flow

```mermaid
flowchart TD
    A(["Choose a role and practice goal"]) --> B{"Interview mode?"}
    B -->|Guided workshop| C["Answer a knowledge check"]
    B -->|Conversational AI| D["Respond to a tailored question"]
    C --> E["Check against the answer key"]
    D --> F["Evaluate the answer against a rubric"]
    E --> G{"Session complete?"}
    F --> G
    G -->|No| H["Continue in the same mode"]
    H -->|Guided| C
    H -->|AI follow-up or next question| D
    G -->|Yes| I["Review scores and missed concepts"]
    I --> J["Study a lesson and take a quiz"]
    J --> K(["Reassess the skill and compare results"])
    classDef focus fill:#4338ca,color:#fff,stroke:#818cf8
    classDef result fill:#115e59,color:#fff,stroke:#2dd4bf
    class A,B focus
    class I,K result
```

## Features

| Workspace | What you can do |
| --- | --- |
| **Profile and targeting** | Choose a role or company, import a résumé or job description, and review the extracted information before saving it. |
| **Interview studio** | Choose a guided workshop or an AI conversation with follow-up questions. Pause and resume a session, or use assessment mode to hold feedback until the end. |
| **Voice and camera** | Dictate an answer, edit the transcript, listen to questions and preview your camera locally on supported browsers. These features depend on browser support and permissions. |
| **Coding and SQL** | Practice five programming and five SQL challenges. Save drafts by challenge and runtime, recover work across devices and check SQL against visible and private datasets. |
| **Reports** | Review the reasoning behind a score, see skipped questions and inspect coding and SQL results separately. |
| **Learning and revision** | Study a recommended lesson, take a quiz and rate recall cards to schedule the next review. |
| **Progress and privacy** | Track activity, compare assessments for the same role and rubric, export records, revoke sessions or delete your account. |

### How scoring works

Guided workshops use a fixed answer key. In conversational interviews, the evaluator must quote an exact passage from your answer and explain its assessment. PrepMate calculates the report from saved turns. Skipped questions are listed separately, and a session with no assessed answers has no score. [Read the scoring rules](docs/AI.md).

## Quick start

Use Node.js 22.17 or later, npm, and Python 3.11 or later. Install Poppler's `pdftotext` for PDF imports. SQLite support is part of the Python standard library on supported builds.

```sh
git clone https://github.com/Umangdokania/PrepMate.git
cd PrepMate
npm ci
# Keep your existing .env if you already have one
test -f .env || cp .env.example .env
npm run doctor
npm run db:seed
npm run dev
```

Open [the candidate workspace](http://localhost:3000). The first startup applies the SQL migrations. The local PostgreSQL-compatible engine persists records under `.data/postgres`. Run one application process per embedded data directory. For a network PostgreSQL instance, set `DATABASE_URL` before startup. Always run commands from the project root.

## First interview

For the shortest local walkthrough, skip document import and choose **Guided workshop**.

1. Register with email and a password of at least 12 characters. Save your name, target role and study preferences.
2. In Documents, import a résumé or job description. Review the extracted text and approve it. AI-assisted extraction offers a second review before structured fields are saved.
3. Open Interview studio. Select **Guided workshop** for three authored knowledge checks that work without a provider. Choose **Conversational AI** for free-form questions when a model is available.
4. Submit an answer, pause and resume the session, then finish. The report shows assessed answers, skipped questions, evidence and revision topics. In assessment mode, detailed feedback appears after completion.
5. Open a recommended lesson, complete its quiz, then choose **Reassess**. Compare results for the same role and rubric in Analytics. Use Revision schedule to adjust the next review date.
6. Try the SQL lab. A fresh dataset is created for every execution. The challenge checks the query against visible and private datasets. A configured Judge0 service enables programming assessments.
7. In AI & account settings, export records, remove a provider credential, reset preparation history or delete the account.

## Architecture

The browser can reach the Node.js server directly or through the optional Cloudflare frontend. Dotted arrows show integrations that depend on the deployment.

```mermaid
flowchart TD
    UI["React workspace"] -->|Direct requests| API["Node.js API"]
    UI -.->|Hosted frontend| CF["Cloudflare Worker"]
    CF -->|Forward API requests| API
    UI -.->|Hosted sign-in| AUTH["Supabase Auth"]
    API --> DB[("PGlite or PostgreSQL")]
    API --> SQL["SQL practice"]
    SQL -->|Local| L["Disposable SQLite process"]
    SQL -->|Production| P["Private SQL worker"]
    API -.-> AI["AI gateway"]
    AI --> M["Selected model provider"]
    API -.-> CODE["Judge0 code runner"]
    API -.-> MAIL["Brevo or Resend"]
    classDef core fill:#4338ca,color:#fff,stroke:#818cf8
    classDef data fill:#115e59,color:#fff,stroke:#2dd4bf
    class UI,API core
    class DB,SQL,AI data
```

| Layer | Implementation |
| --- | --- |
| Web interface | React 19 and TypeScript, bundled with esbuild. Monaco provides the code editor. |
| Application API | Node.js handles sessions, interview turns, assessment, model requests and reports. Zod validates data. |
| Persistence | Embedded PGlite for local development and network PostgreSQL for production. |
| Execution | Python and SQLite provide disposable SQL datasets. An isolated Judge0 service runs candidate programs. |
| Deployment | The optional Cloudflare Worker serves frontend assets and forwards API requests to the Node.js backend. |

**Deployment boundary.** A frontend deployment alone cannot run interviews. Production requires a running API, PostgreSQL, hosted authentication and the private SQL service. Set the Worker's `API_ORIGIN` to the backend HTTPS origin. See the [deployment guide](docs/DEPLOYMENT.md) for the Docker Compose and Cloudflare setup.

## Enable integrations

PrepMate supports OpenAI, Gemini, Anthropic, Groq, OpenRouter, DeepSeek and Ollama. You can test a model connection and choose separate models for evaluation, lessons and mentoring. Each interview keeps its original provider and model.

Keep credentials in your local `.env` or your deployment secret manager. Use [the example configuration](.env.example) as a reference. Never commit live credentials.

| Feature | Configuration |
| --- | --- |
| Managed AI | Set at least one server-side provider key. Set `DEFAULT_AI_PROVIDER` and `DEFAULT_AI_MODEL` to offer one-click setup after consent. Otherwise select from the provider's model catalog in Settings. |
| Personal credentials | Enable a provider only after its terms permit the intended use. Configure credential encryption and the explicit provider allowlist. OpenRouter supports an optional server-side PKCE flow. |
| Self-hosted inference | Set `OLLAMA_URL` to an authorized operator-controlled service. Candidates select from its models. |
| Hosted identity | Configure Supabase Auth to enable email verification, OTP, password recovery and the selected OAuth providers. Local password registration works independently. |
| Coding | Set `JUDGE0_URL` to an isolated Judge0 instance. The UI retrieves the runtime catalog. |
| Monaco | Run `npm run editor:install` with registry access, then rebuild. The browser loads the editor from this application. A source textarea works when the assets are absent. |
| SQL | Local development uses a disposable SQLite child process. Production uses the private resource-limited worker in Compose. |
| Email | Choose Brevo or Resend for app notifications. Configure Supabase SMTP separately for authentication emails. See [email setup](docs/EMAIL_SETUP.md). |

## Configuration checks

Run `npm run doctor` for local prerequisites. Run `npm run doctor -- --release` inside the deployment environment to require the full integration configuration. Compose supplies the database and SQL URLs only inside the container. This check does not contact vendors, test credentials, or certify a deployment.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Build and start the local server |
| `npm run build` / `npm start` | Build release assets / serve the built application |
| `npm run db:migrate` | Apply outstanding migrations |
| `npm run db:seed` | Apply migrations and populate the employer catalog idempotently |
| `npm run lint` / `npm run typecheck` | Run project source rules / strict TypeScript checks |
| `npm test` | Build and run domain, request-handler, worker, adapter and React DOM tests |
| `npm run test:http` | Start isolated web and SQL worker processes and exercise the candidate journey over loopback HTTP |
| `npm run test:browser` | Run the browser journey using an installed Playwright Chromium runtime |

The browser test starts a temporary HTTP server and uses a disposable local data directory unless `DATABASE_URL` is supplied. Use a disposable database for this command. `PLAYWRIGHT_MODULE` accepts an absolute path to an existing Playwright installation.

## Project guides

- [Implementation status and outstanding acceptance criteria](IMPLEMENTATION_STATUS.md)
- [Architecture and database design](ARCHITECTURE.md)
- [Deployment and environment configuration](docs/DEPLOYMENT.md)
- [API reference](docs/openapi.json)
- [AI prompts and scoring](docs/AI.md)
- [Security and privacy](SECURITY.md)

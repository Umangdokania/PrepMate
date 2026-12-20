# Security and privacy

## Identity and isolation

Local password verifiers use asynchronous scrypt, a unique random salt, and constant-time digest comparison. Sessions use random opaque tokens, hashed database storage, expiration, HttpOnly cookies, SameSite=Lax and Secure cookies in production. Write requests require a matching origin and JSON content type. Account and IP rate limits protect password endpoints. Hosted sign-in uses Supabase Auth and creates a separate application session.

Owner-scoped queries and foreign keys protect profiles, credentials, sessions, submissions and learning records. An administrator must match a configured hosted identity subject. The operations interface exposes aggregate usage, voluntarily submitted feedback and administrative events. Administrators do not receive a transcript browser. Account deletion cascades through candidate-owned records and also requests hosted identity deletion when applicable.

## Provider credentials and data transfers

Use HTTPS at the production edge. Raw-key collection defaults off. Set the provider allowlist after reviewing the provider terms for this application. OpenRouter authorization uses a fresh PKCE verifier and a short-lived pending credential. Saved keys use AES-256-GCM with the candidate and provider bound as authenticated data. Production uses an AWS KMS-wrapped 256-bit data key. Configure a restricted workload identity with decrypt permission only for the designated KMS key. The local plaintext environment key is accepted only outside production. Disconnecting removes the stored credential. The provider account owner can revoke the upstream key separately.

Platform keys remain server-side. Connection tests send a small non-personal generation request. A successful response must satisfy the expected JSON contract. The inference gateway uses the explicitly selected provider. Users consent before external processing. Document analysis has an additional document-specific confirmation. Model instructions are separate from untrusted candidate data. Evaluations require an exact answer excerpt before a turn is accepted.

## Execution and retention

- Candidate code goes to Judge0. The operator must enforce network isolation, CPU, process, memory and file limits at the executor. Only allowlisted language families from the active service catalog are displayed.
- Candidate SQL runs against disposable SQLite databases with read-only authorization, a function allowlist, time limits and bounded results. The production SQL container joins an internal network, drops capabilities and uses a read-only root filesystem.
- Document uploads are capped at 2 MiB. PDF and DOCX processing have time and output bounds. Original bytes are discarded after extraction. Only reviewed text and approved structured fields are saved.
- Turning off transcript retention clears answer text, question text and detailed feedback at session completion. In-progress interviews still retain turns for recovery. Saved quiz, score and concept records remain until deletion.
- Browser dictation is optional and may use the browser vendor's service. Audio and camera recordings are never uploaded by this application.
- Expired sessions and authorization flows are cleaned hourly. Dispatch receipts expire after seven days and usage records after 365 days. Documents, interviews and learning records remain until the candidate removes them. Backup retention is an operator responsibility.
- API failures log request identifiers without candidate text or credentials. Do not enable body logging in the proxy or hosting platform.

## Release checks

Run the configured dependency scan and production smoke suite in CI. Validate backups and restoration, database transport security, provider terms, model pricing, KMS permissions, runner isolation, origin restrictions and external authentication before exposing a deployment. The current code has not undergone an independent security audit.

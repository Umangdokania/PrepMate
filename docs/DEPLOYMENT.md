# Deployment and environment

## Development

Install the locked npm dependencies. Start from `.env.example`. The default address is `http://localhost:3000`. `npm run db:seed` creates the local data store and company catalog. `npm run dev` rebuilds once and starts the server. Restart after changing code or environment variables.

## Production topology

1. Provide PostgreSQL, a private SQL worker, an HTTPS reverse proxy, and a long-running Node service. Use an egress policy that allows the chosen external providers. Configure encrypted PostgreSQL transport according to the host's certificate requirements.
2. Configure `SUPABASE_URL` (HTTPS) and `SUPABASE_PUBLISHABLE_KEY` for hosted login. Production startup rejects missing hosted login configuration and origins containing paths or trailing slashes. Set `NODE_ENV=production`, the exact public HTTPS `APP_ORIGIN`, `DATABASE_URL`, and `SQL_SERVICE_URL`. Set secrets using the host's secret manager. Use a distinct staging database and credentials.
3. For the supplied Compose deployment, create a URL-safe random `POSTGRES_PASSWORD` in the deployment environment, then run `docker compose up --build -d`. The example binds the web port to the host loopback for a TLS reverse proxy. Database and SQL worker ports stay internal. Compose's web service supplies its own database URL. The image build downloads pinned optional Monaco assets.
4. Run `docker compose exec web node dist/server.mjs seed` to populate the catalog. Schema migration runs before the web listener starts. Check `GET /api/v1/health` through the actual proxy.
5. Run a disposable candidate journey including sign-in, provider generation, SQL, a real Judge0 submission, learning and account deletion. Verify restore and monitoring before launch. The repository contains deployment configuration but no public deployment receipt.

### Public HTTPS with Compose

On the deployment host, point a public hostname at the host and allow inbound TCP ports 80 and 443. Set `PUBLIC_HOST` to the bare hostname and provide the production credentials described above. Add `https://YOUR_HOST/auth/callback` to the Supabase redirect allowlist. Run the following from the project directory.

```bash
docker compose -f docker-compose.yml -f compose.production.yml up --build -d
docker compose -f docker-compose.yml -f compose.production.yml exec web node dist/server.mjs seed
```

Check `https://YOUR_HOST/api/v1/health` for a ready response. Caddy obtains and renews the TLS certificate and persists it in the proxy data volume. Public coding execution requires a private Judge0 endpoint.

## Configuration reference

| Variable | Use |
| --- | --- |
| APP_ORIGIN, HOST, PORT | Canonical origin for browser writes and auth redirects, listener interface and port |
| DATABASE_URL, DATA_DIR | Network PostgreSQL connection, or development-only embedded data directory |
| POSTGRES_PASSWORD | Compose database password used to build the internal connection URL |
| SQL_SERVICE_URL | Private SQL worker origin. Production SQL execution requires it. |
| PDFTOTEXT | Poppler executable path. Defaults to pdftotext on PATH. |
| OPENAI_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, DEEPSEEK_API_KEY | Server-owned credentials for the corresponding managed providers |
| DEFAULT_AI_PROVIDER, DEFAULT_AI_MODEL | Explicit managed default used by the one-click setup after candidate consent |
| OLLAMA_URL | Operator-approved inference origin. The application accepts no user-defined provider URLs. |
| AI_DAILY_CALLS | Initial per-user call limit. Authorized administrators can override it in the operations page. |
| MODEL_BLENDED_USD_PER_MILLION | JSON mapping of exact Provider/model to an operator-maintained blended rate. Unpriced usage has no cost estimate. |
| BYOK_APPROVED_PROVIDERS | Comma-separated provider names approved for personal key collection |
| OPENROUTER_AUTHORIZATION | Enables OpenRouter PKCE when credential encryption is ready |
| CREDENTIAL_KEY | Development AES key, 32 random bytes in base64 |
| AWS_REGION, AWS_KMS_KEY_ID, CREDENTIAL_KEY_CIPHERTEXT | Production KMS region, wrapping key and base64 ciphertext for an existing 32-byte data key |
| SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY | Enable server-side hosted identity |
| SUPABASE_SERVICE_ROLE_KEY | Server-only identity administration credential for permanent hosted-account deletion |
| AUTH_PHONE_OTP, AUTH_OAUTH_PROVIDERS | Enable configured SMS login and a comma-separated subset of google,github,azure |
| ADMIN_AUTH_SUBJECTS | Comma-separated verified Supabase subject UUIDs with operations access |
| JUDGE0_URL, JUDGE0_TOKEN | Separate isolated Judge0 origin and optional X-Auth-Token |

### Hosted authentication

Enable each advertised OAuth provider in Supabase and register its provider-specific callback. Allow the application's exact `/auth/callback` URL in Supabase. Configure SMTP and SMS delivery as applicable. Install the link templates described in EMAIL_SETUP.md. Enable email confirmation. Test same-browser OAuth callbacks and expired codes. Changing identity backends on an installation with existing local accounts needs an explicit migration.

### Google sign-in on localhost

Enable Google in Supabase Auth and copy the Supabase callback URL into your Google OAuth web client's authorized redirect URIs. Store the Google client ID and secret in the Supabase Google provider settings. Add `http://localhost:3000/auth/callback` to the Supabase redirect allowlist. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `AUTH_OAUTH_PROVIDERS=google` in the app environment, then restart. Verify **Continue with Google** on the login page with a Google account authorized for your OAuth application.

### Personal credentials and KMS

Provision a KMS-wrapped AES-256 data key and place only its ciphertext and wrapping-key identifier into the deployment configuration. The service invokes the AWS CLI with the encrypted input on stdin. The production container includes the CLI. Provide AWS credentials through workload identity. Retain the wrapping key and matching encrypted data key across restarts. Replacing the data key requires re-encryption of existing connection records. Users can rotate an individual provider key by reconnecting and passing a new generation test.

### External execution

Use an operator-controlled Judge0 instance. Confirm its active language catalog, queue, disabled networking, filesystem isolation and resource limits independently. The SQL service uses per-request subprocesses, bounded parallelism, CPU and address-space limits in Linux, a read-only filesystem and an internal Compose network. Running SQL in an unrelated external service requires the same request and response contract as workers/service.py.

### References

[Supabase password authentication](https://supabase.com/docs/guides/auth/passwords) · [Supabase PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) · [OpenRouter authorization](https://openrouter.ai/docs/guides/overview/auth/oauth) · [AWS KMS data keys](https://docs.aws.amazon.com/kms/latest/APIReference/API_GenerateDataKey.html) · [Judge0 execution API](https://ce.judge0.com/) · [PGlite](https://pglite.dev/docs/)

## Cloudflare Free frontend with AWS EC2 backend

Use the Cloudflare Workers Free plan. The static site serves the browser and the Worker forwards /api/* to the HTTPS backend, including session cookies and streamed responses. Only upload dist/public as static assets. Keep Supabase, database and Gemini secrets on the backend.

1. Choose a Cloudflare workers.dev subdomain and an AWS backend DNS name you control. On EC2 install Docker with Compose, copy the project source, and create the production .env using the production configuration above. Set PUBLIC_HOST to the backend DNS hostname and FRONTEND_ORIGIN to the exact HTTPS Worker origin without a trailing slash. Point the backend DNS record at the EC2 instance and allow inbound ports 80 and 443. Restrict administrative access to your own address or use AWS Session Manager.
2. On EC2 validate the combined configuration with `docker compose -f docker-compose.yml -f compose.production.yml config -q`. The SQL worker readiness endpoint stays on the private network and Compose waits for both SQL and PostgreSQL before starting the API. Then run `docker compose -f docker-compose.yml -f compose.production.yml up -d --build`. Verify `https://YOUR_BACKEND_HOST/api/v1/health`. Use a private production compiler endpoint for code execution.
3. From the project root, authenticate with Cloudflare and run `npx wrangler@4 deploy --var API_ORIGIN:https://YOUR_BACKEND_HOST`. Use the same variable on subsequent deployments. The build publishes the frontend assets and API proxy together.
4. In Supabase Auth URL Configuration, set Site URL to the Worker origin and add its /auth/callback URL to allowed redirects. Keep the local callback for development.
5. Open /api/v1/health on the Worker hostname, refresh /app/setup, then verify sign-in, a recovery email, and an interview turn using the public frontend.

# PaySplit

PaySplit is a salary-splitting app for people paid in Nigeria. A customer signs up, verifies their email and completes identity verification (BVN, NIN or an international ID, plus a liveness check through Didit). They then receive a dedicated salary account (a Paystack dedicated virtual account). They set up to 20 split rules, each a fixed amount or a percentage, with priority 1–10. When a salary credit is confirmed, the split engine runs the rules in priority order and moves each share into **Wallets**, which are balances PaySplit holds in its own double-entry ledger, or to **Beneficiaries** (external bank accounts). Whatever no rule takes stays in the salary account. Integrated providers: **Paystack** (dedicated accounts, inbound credits, bank lookup and transfers), **Didit** (KYC and liveness) and **Brevo** (transactional email). Each one has a built-in fake, used in development and tests.

> By default (`PAYOUTS_MODE=ledger`) a split books each beneficiary transfer as successful: the share leaves the salary account, but nothing is sent to the bank. Setting `PAYOUTS_MODE=provider` sends transfers made from then on through Paystack. See [Deployment Overview](#deployment-overview).

---

## Live Deployment & Demo

- **Frontend:** https://paysplitv1.vercel.app/
- **Backend API:** `https://paysplit-ozws.onrender.com` (the API origin allowed in the CSP in [`frontend/vercel.json`](frontend/vercel.json)), with routes under `/api/v1`
- **Health check:** `https://paysplit-ozws.onrender.com/health/db` (runs `SELECT now(), version()`; see [`health.py`](backend/app/api/health.py))
- **Demo video:** [`docs/demo/paysplit-demo.webm`](docs/demo/paysplit-demo.webm), a narrated two-minute walkthrough of the test account. It covers sign-in, the email code, profile, the camera identity check, the setup checklist, paying a salary that splits at once, and the transactions, wallets and split rules pages. It is a WebM file (about 25 MB): on GitHub, open it and choose **View raw** to play or download it in the browser.
- **Test account:** sign in with `test@gmail.com` / `test` (see [Test (demo) account](#test-demo-account)). It is on only where the backend sets `DEMO_ACCOUNT_ENABLED=true`.

### Test (demo) account

The test account is a real customer account with three shortcuts, so the whole journey can be shown without a bank, an identity provider or real money ([`demo/service.py`](backend/app/modules/demo/service.py)):

- **Email code:** always `000000`. Nothing is ever emailed to the test address.
- **Identity check:** the same screens as a real customer (profile, region and ID type, then the verification window). The camera opens and takes the ID photo(s) and a selfie with liveness prompts. The photos stay in the browser and are never uploaded, and the check is approved at once.
- **Pay salary:** a yellow **Test account** banner, the only visible difference from a real account, credits the salary account like an employer would. Each test salary splits straight away by the active rules, whatever the date.

Everything else (salary account, wallets, beneficiaries, split rules, Run Now, transactions, receipts and settings) is the real app.

- **Creating it:** signing in with the test email and password creates the account the first time. It then continues at the email code, like a new signup. It can also be created through **Sign up** with the test email.
- **Resetting it:** in the admin console, **Settings → Demo account → Reset demo account** (administrators only) closes the current test account and signs it out everywhere. The next sign-in starts from the beginning. Its old records are kept, under a retired address, for the ledger and audit history.
- **Safety:** the settings refuse `DEMO_ACCOUNT_ENABLED=true` together with `PAYSTACK_MODE=live` or `PAYOUTS_MODE=provider`, so the test account can never touch real money. The address, password and switch are `DEMO_ACCOUNT_EMAIL`, `DEMO_ACCOUNT_PASSWORD` and `DEMO_ACCOUNT_ENABLED`.

---

## Architecture & Approach Overview

PaySplit is a React single-page app that talks to a FastAPI REST API over `/api/v1`, with PostgreSQL behind it. The API sends all money movement through one ledger, and reaches every outside service through a swappable adapter.

1. **Frontend SPA** ([`frontend/package.json`](frontend/package.json))
   - **API client:** [`api-client.ts`](frontend/src/lib/api-client.ts) prefixes every path with `/api/v1` and sends cookies (`credentials: "include"`) so the HttpOnly refresh cookie travels with each request. It keeps the access token in memory only.
   - **Per-domain modules:** each feature under [`src/features/`](frontend/src/features) has its own `api.ts` and TanStack Query `hooks.ts` (auth, onboarding, salary-account, wallets, beneficiaries, destinations, split-rules, splits, transactions, dashboard, inbox, settings, system, admin).
   - **Route guards** in [`src/app/guards/`](frontend/src/app/guards):
     - customer: `RequireAuth`, `RequireVerifiedEmail` and `RequireKyc`;
     - admin console under `/admin`: `RequireAdmin`.
     - Routes are defined in [`router.tsx`](frontend/src/app/router.tsx).
   - **Shared UI:**
     - primitives in [`src/components/ui/`](frontend/src/components/ui) (button, modal, text-field, select-field, otp-input, pagination and others), built on `radix-ui` and shadcn;
     - composed pieces in [`src/components/common/`](frontend/src/components/common) (`MaskedField`, `AmountInput`, `StatusBadge` and others);
     - shells in [`src/components/layout/`](frontend/src/components/layout).
   - **Responsive approach:** Tailwind CSS v4 breakpoints and container queries (`@container` / `@[..]:` variants), plus a [`useMediaQuery`](frontend/src/hooks/useMediaQuery.ts) hook.
2. **Backend REST API** ([`backend/pyproject.toml`](backend/pyproject.toml))
   - **Modular routers and modules:** the routers are wired in [`router.py`](backend/app/api/v1/router.py). The domains in [`backend/app/modules/`](backend/app/modules) are:
     - `auth` and `users`;
     - `kyc` and `documents`;
     - `salary_account`, `wallets`, `beneficiaries`, `split_rules` and `splits`;
     - `ledger`, `transactions` and `payouts`;
     - `notifications`, `audit` and `admin`;
     - `demo` (the test account).

     Webhooks ([`webhooks.py`](backend/app/api/v1/webhooks.py)) and system status ([`system.py`](backend/app/api/v1/system.py)) live in `app/api/v1`.
   - **Double-entry ledger and idempotency:** [`ledger/service.py`](backend/app/modules/ledger/service.py) `post_journal` rejects unbalanced journals. Customer accounts (salary, wallet) can never go below zero; only `external` clearing accounts can.
     - **What writes journals:**
       - inbound salary credits ([`inbound.py`](backend/app/modules/salary_account/inbound.py));
       - split allocations ([`engine.py`](backend/app/modules/splits/engine.py));
       - wallet-to-salary moves ([`wallets/router.py`](backend/app/modules/wallets/router.py));
       - payout bookings and reversals ([`payouts/service.py`](backend/app/modules/payouts/service.py)).
     - **Locking:** `lock_accounts` takes `SELECT … FOR UPDATE` on the affected ledger accounts in id order, so two journals can't deadlock or overwrite each other's balance.
     - **Idempotency:** a unique `idempotency_key` on `ledger_journals`. Money endpoints (run-now split, wallet move, KYC, salary account) require an `Idempotency-Key` header. Split executions store their own unique `idempotency_key`.
   - **Priority-ordered split engine** ([`engine.py`](backend/app/modules/splits/engine.py)):
     - **Order:** rules run by `priority` (1–10). Ties go to creation time, then id.
     - **Percentage base:** a percentage is of the confirmed, unsplit salary being split. It is rounded down, and never based on what earlier rules left or on the monthly salary the customer typed in.
     - **Insufficient funds:** a rule that doesn't fit what's left is skipped whole (`INSUFFICIENT_FUNDS`), never paid in part, and lower-priority rules still run.
     - **Remainder:** stays in the salary account.
     - **Triggers:**
       - **Automatically** when a salary credit is confirmed, unless it's before the salary day or that pay cycle was already split. Only unsplit salary is split.
       - **On "Run now"** (preview token plus `Idempotency-Key`). This splits the whole salary account balance, not only new salary.
       - **From an admin test pay-in.**
       - **From the test account's "Pay salary".** This splits on arrival every time, and shows as "Automatic".
     - **Settings** (in [`config.py`](backend/app/core/config.py)): `max_split_rules_per_user` (20), `salary_early_window_days` (10), `PAYOUTS_MODE` and `PAYOUTS_GIVE_UP_HOURS`.
   - **External rails and pluggable providers:**
     - **Payments, virtual accounts and transfers:** the `PaymentsProvider` protocol is in [`payments/base.py`](backend/app/integrations/payments/base.py).
       - **Paystack:** [`paystack.py`](backend/app/integrations/payments/paystack.py). Webhooks are verified with HMAC-SHA512 using `PAYSTACK_WEBHOOK_SIGNING_SECRET`, plus an optional `PAYSTACK_WEBHOOK_IP_ALLOWLIST`, and every inbound credit is re-verified with Paystack before it is booked.
       - **Fake:** [`fake.py`](backend/app/integrations/payments/fake.py).
       - **Selection:** `PAYMENTS_PROVIDER` (`paystack` | `fake` | `internal`) and `PAYSTACK_MODE` (`test` | `live`; live asks customers for their BVN and bank account). If `paystack` is set with no key in a development environment, the API falls back to the fake.
       - **Placeholders:** [`flutterwave.py`](backend/app/integrations/payments/flutterwave.py) and [`mono.py`](backend/app/integrations/payments/mono.py) are not implemented.
     - **KYC and liveness:**
       - **Didit:** [`didit.py`](backend/app/integrations/kyc/didit.py). Webhooks are checked with HMAC-SHA256 and a freshness check in [`didit_webhook.py`](backend/app/integrations/kyc/didit_webhook.py).
       - **Fake:** [`kyc/fake.py`](backend/app/integrations/kyc/fake.py).
       - **Selection:** `KYC_PROVIDER` (`didit` | `fake`), plus the `DIDIT_*` variables. Dojah is explicitly unsupported.
     - **Transactional email:** Brevo ([`brevo_client.py`](backend/app/integrations/email/brevo_client.py)), enabled by `BREVO_API_KEY` and `EMAIL_FROM`; with no key, emails are skipped. Money and account emails are sent after the database commit ([`delivery.py`](backend/app/modules/notifications/delivery.py)).
   - **RBAC and auditability:**
     - **Admin guard:** `require_admin` and `require_permission` in [`admin/deps.py`](backend/app/modules/admin/deps.py) check a separate admin JWT (`ADMIN_JWT_SECRET`), the token version, a live session and the optional `ADMIN_IP_ALLOWLIST`.
     - **Roles:** `admin` and `support`, defined in [`admin/common.py`](backend/app/modules/admin/common.py). Support is read-only plus KYC re-check; admins can also create and manage test pay-ins and reset the test account.
     - **Audit log:** an `audit_logs` table ([`audit/models.py`](backend/app/modules/audit/models.py)) with actor, action, target, IP, request id and metadata.
     - **Admin capabilities:**
       - overview;
       - user search and detail (wallets, beneficiaries, rules, executions, transactions);
       - a per-transaction ledger trace;
       - salary payments;
       - KYC re-check;
       - test pay-ins (preview, run, check, cancel, split);
       - resetting the test account (Settings).

       _TODO: manual KYC review and a reconciliation job are not implemented. [`reconcile.py`](backend/app/jobs/reconcile.py) is a placeholder._

---

## Repository Structure

```text
.
├── README.md
├── docs/
│   └── demo/                      # paysplit-demo.webm: the narrated walkthrough video
├── backend/
│   ├── pyproject.toml             # package metadata, ruff/mypy/pytest config
│   ├── requirements.txt           # pinned runtime dependencies
│   ├── requirements-dev.txt       # + pytest, ruff, mypy, httpx2
│   ├── .env.example               # every backend env var name, with comments
│   ├── alembic.ini
│   ├── alembic/versions/          # 0001 … 0022 schema migrations
│   ├── app/
│   │   ├── main.py                # create_app(): middleware, CORS, routers
│   │   ├── api/                   # health.py, deps.py, v1/ (router, webhooks, system, meta)
│   │   ├── core/                  # config, security (JWT), crypto (AES-GCM), rate limit, logging
│   │   ├── db/                    # engine and session
│   │   ├── integrations/          # payments/ (paystack, fake), kyc/ (didit, fake), email/ (brevo)
│   │   ├── modules/               # one package per domain (auth, kyc, ledger, splits, admin, …)
│   │   ├── jobs/                  # retry_pending_transfers (real); monthly_split, reconcile (placeholders)
│   │   ├── templates/             # email templates, receipt and statement HTML
│   │   └── utils/                 # idempotency and money helpers
│   └── tests/
│       ├── conftest.py            # per-test SQLite database, fake email
│       ├── fakes/                 # fake email and KYC providers
│       ├── unit/
│       └── integration/
└── frontend/
    ├── package.json / package-lock.json
    ├── vercel.json                # SPA rewrite and security headers (CSP, HSTS)
    ├── vite.config.ts             # VITE_ allowlist, preview headers, no source maps
    ├── vitest.config.ts
    ├── .env.example               # VITE_API_BASE_URL, VITE_APP_ENV
    ├── scripts/                   # post-build checks: bundle secrets, security headers
    ├── PaySplit/                  # design exports (SVG/PNG)
    └── src/
        ├── app/                   # router, providers, guards/
        ├── components/            # ui/, common/, layout/
        ├── features/              # one folder per domain (api.ts, hooks.ts, pages, tests)
        ├── hooks/
        ├── lib/                   # api-client, money, idempotency, errors, format
        └── config/                # env parsing and allowed VITE_ keys
```

---

## Setup & How to Run Locally

### Prerequisites

- **Python** `>=3.12` (from `requires-python` in [`pyproject.toml`](backend/pyproject.toml); developed on 3.12.3).
- **Node.js and npm:** _TODO: the repo pins no Node version (there is no `engines` field or `.nvmrc`). Developed on Node v24.21.0._
- **PostgreSQL:** the app is built for Postgres via `psycopg` (hosted on Neon, per `.env.example`). Tests use SQLite.

### 1. Start the Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
```

These variables in `backend/.env` matter for local development:

| Variable | Why |
|---|---|
| `DATABASE_URL` | Required. Your Postgres connection string. |
| `ENVIRONMENT` | `development` (or `test` / `local`) relaxes the secret checks. Anything else requires real secrets. |
| `FRONTEND_ORIGIN` | CORS origins; the default allows `http://localhost:5173` and `http://127.0.0.1:5173`. |
| `PAYMENTS_PROVIDER` | Use `fake` to work without Paystack. `paystack` with an empty `PAYSTACK_SECRET_KEY` also falls back to the fake in development. |
| `KYC_PROVIDER` | `fake` (the default) or `didit`. |
| `BREVO_API_KEY` / `EMAIL_FROM` | Optional locally; with no key, emails are skipped. |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` | The admin console login. |
| `DEMO_ACCOUNT_ENABLED` | `true` turns on the test account (`test@gmail.com` / `test`, code `000000`). |

> **Development defaults:** [`config.py`](backend/app/core/config.py) has built-in development values for `JWT_SECRET`, `TOKEN_HMAC_SECRET`, `IDENTITY_HMAC_KEY`, the unsubscribe token secret and `ADMIN_JWT_SECRET`, and an all-zero `BENEFICIARY_ENC_KEYS` key. They are for local use only. Outside `ENVIRONMENT=development/test/local` the API refuses to start until each is replaced with a real value (at least 32 characters; a 32-byte base64 key for encryption).

Apply the migrations, then run the API:

```bash
alembic upgrade head
uvicorn app.main:app --reload
```

- **Health check:** `http://localhost:8000/health/db`
- **OpenAPI docs:** `http://localhost:8000/docs` (turned off when `ENVIRONMENT=production`)

### 2. Start the Frontend

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev
```

- **Local URL:** `http://localhost:5173`
- **API base URL:** set `VITE_API_BASE_URL=http://localhost:8000` (the client appends `/api/v1`). If it is empty, the client calls the same origin. There is no Vite dev proxy.
- **Allowed variables:** only `VITE_API_BASE_URL` and `VITE_APP_ENV` are allowed ([`env-keys.ts`](frontend/src/config/env-keys.ts)). Dev and build fail on any other `VITE_` variable.

---

## Running Tests & Quality Checks

**Backend:**

```bash
(cd backend && .venv/bin/ruff check app tests)
(cd backend && .venv/bin/ruff format --check app tests)
(cd backend && .venv/bin/mypy)
(cd backend && .venv/bin/python -m pytest -q)
```

**Frontend:**

```bash
(cd frontend && npm run lint)
(cd frontend && npx tsc -b)
(cd frontend && npx vitest run)
(cd frontend && npm run build)   # also runs scripts/check-bundle-secrets.mjs and check-security-headers.mjs
```

**End-to-end:** _TODO: there is no e2e suite in the repo yet (no Playwright or Cypress config)._

**CI:** _TODO: there is no CI workflow in the repo (no `.github/workflows`)._

**How tests isolate the database and mock providers:**
- Every backend test gets a fresh SQLite database file in pytest's `tmp_path` ([`conftest.py`](backend/tests/conftest.py)). Postgres-only types (`CITEXT`, `INET`, `BYTEA`) are compiled to SQLite equivalents, and a `now()` function is registered.
- Email goes to a `FakeEmailClient` ([`tests/fakes/email.py`](backend/tests/fakes/email.py)). Emails queued "after commit" are delivered in place, so tests can assert on them.
- KYC uses [`tests/fakes/kyc.py`](backend/tests/fakes/kyc.py), and payments use the in-app fake provider (`PAYMENTS_PROVIDER=fake`). Provider HTTP calls are replaced, so no test reaches Paystack, Didit or Brevo.
- Frontend tests run in Vitest with `jsdom` and Testing Library ([`vitest.config.ts`](frontend/vitest.config.ts), setup in `src/test/setup.ts`).

---

## Deployment Overview

### Backend (Render)

The API is hosted on Render (it is the origin in the frontend CSP, and the `.env.example` comments name "the API on Render"), with PostgreSQL on Neon.

- **Deploy files:** _TODO: there is no `render.yaml` or `Procfile` in the repo; record the Render build and start commands. Locally the start command is `uvicorn app.main:app`, and migrations are `alembic upgrade head`._
- **Cron:** with `PAYOUTS_MODE=provider`, schedule `python -m app.jobs.retry_pending_transfers` (every 5–15 minutes).

**Required environment variables** (names from [`backend/.env.example`](backend/.env.example)):

| Variable | Purpose |
|---|---|
| `ENVIRONMENT` | `production` turns on the strict secret checks and hides `/docs`. |
| `DATABASE_URL` | The Neon pooled Postgres URL (host containing `-pooler`). |
| `JWT_SECRET`, `TOKEN_HMAC_SECRET` | Sign customer access tokens and hash stored tokens. |
| `UNSUBSCRIBE_TOKEN_SECRET` | Signs the unsubscribe links in emails. |
| `ADMIN_JWT_SECRET` | Signs admin console tokens. |
| `IDENTITY_HMAC_KEY` | Fingerprints identity numbers (duplicate-identity checks). |
| `BENEFICIARY_ENC_KEYS`, `BENEFICIARY_ENC_ACTIVE_KEY_ID` | AES-GCM keys for beneficiary account numbers (`{"k1":"<base64 32 bytes>"}`). |
| `BENEFICIARY_HMAC_KEY` | Fingerprints beneficiary account numbers. |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | Refresh cookie flags (`true` / `none` when Vercel calls Render). |
| `FRONTEND_ORIGIN` | CORS allowlist: `https://paysplitv1.vercel.app`, with no trailing slash. |
| `BREVO_API_KEY`, `EMAIL_FROM` | Transactional email. |
| `KYC_PROVIDER`, `DIDIT_API_KEY`, `DIDIT_WEBHOOK_SECRET`, `DIDIT_WORKFLOW_ID_*`, `KYC_RETURN_URL` | Didit identity verification. |
| `PAYMENTS_PROVIDER`, `PAYSTACK_MODE`, `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SIGNING_SECRET`, `PAYSTACK_PREFERRED_BANK` | Paystack accounts and webhooks. `test` mode needs an `sk_test_` key and `test-bank`; `live` mode needs an `sk_live_` key and a live bank. |
| `PAYOUTS_MODE`, `PAYOUTS_GIVE_UP_HOURS` | `ledger` (default: beneficiary transfers are booked as successful, nothing is sent) or `provider` (they are sent through Paystack). |
| `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`, `ADMIN_BOOTSTRAP_FIRST_NAME`, `ADMIN_BOOTSTRAP_LAST_NAME`, `ADMIN_BOOTSTRAP_ROLE` | The first admin account. |
| `ADMIN_IP_ALLOWLIST` | Optional IP/CIDR restriction for the admin console. |
| `DEMO_ACCOUNT_ENABLED`, `DEMO_ACCOUNT_EMAIL`, `DEMO_ACCOUNT_PASSWORD` | The test account (off by default). Refused with `PAYSTACK_MODE=live` or `PAYOUTS_MODE=provider`. |

> **Each secret** (`JWT_SECRET`, `TOKEN_HMAC_SECRET`, `UNSUBSCRIBE_TOKEN_SECRET`, `ADMIN_JWT_SECRET`, `IDENTITY_HMAC_KEY`, `BENEFICIARY_HMAC_KEY`) must be a value of your own, at least 32 characters, outside `ENVIRONMENT=development/test/local`; the API refuses to start otherwise. Run `alembic upgrade head` on each deploy that adds a migration.

### Frontend (Vercel)

- **Build:** `npm run build` (`tsc -b && vite build`, then the post-build secret and header checks). Output goes to `dist/`.
- **Build environment:** `VITE_API_BASE_URL` (the Render API origin) and `VITE_APP_ENV`.
- **SPA rewrite:** [`vercel.json`](frontend/vercel.json) rewrites `/(.*)` to `/index.html`. It also sets the CSP (`connect-src` must name the API origin; `frame-src` allows `https://verify.didit.me`), HSTS, `nosniff`, the Referrer-Policy and the Permissions-Policy (camera for Didit), and adds `noindex` on `/admin`.

---

## Tool-Choice Writeup

These are the tools, languages, libraries and services this repository actually uses, and why each fits PaySplit.

### 1. Sandboxes & Development/Verification Tools

- **Paystack test mode** (`PAYSTACK_MODE=test`, `PAYSTACK_PREFERRED_BANK=test-bank`)
  **Why:** it creates real test dedicated accounts without moving money. The config refuses an `sk_live_` key in test mode.
- **Built-in fake providers** (payments, KYC, email)
  **Why:** the whole flow, from signup to split, runs locally and in tests with no provider keys.
- **Test (demo) account** ([`demo/`](backend/app/modules/demo))
  **Why:** anyone can try the full customer journey, including a camera identity check and salary splits, with a fixed email code and self-paid test salaries. It is the same app with one banner, and the settings keep it away from real money.
- **Admin test pay-ins** ([`admin/payins.py`](backend/app/modules/admin/payins.py))
  **Why:** they credit a salary account through the same inbound path as a real credit, to show splits end to end. They are only available when pay-ins are enabled and Paystack is in test mode (or the fake provider is in use).
- **pytest with per-test SQLite**
  **Why:** fast, isolated database state for ledger and split assertions.
- **ruff and mypy** (with the pydantic plugin)
  **Why:** keep the backend consistently formatted and type-checked, including settings models.
- **Vitest, Testing Library and jsdom**
  **Why:** component and route tests for guards, forms and money formatting without a browser.
- **Post-build scripts** ([`frontend/scripts/`](frontend/scripts))
  **Why:** they fail the build if the bundle contains anything that looks like a secret, or if the security headers drift.

### 2. Languages

- **Python** (backend API, jobs and migrations)
  **Why:** FastAPI and SQLAlchemy give typed request models and explicit transactions, which suit ledger code.
- **TypeScript** (frontend)
  **Why:** typed API responses and zod-validated forms catch money and ID mistakes at compile time.
- **SQL** (via Alembic migrations)
  **Why:** check constraints such as non-negative customer balances and allowed transaction types are enforced by Postgres itself.

### 3. Frameworks & Libraries

#### Frontend

Manifest: [`frontend/package.json`](frontend/package.json). Versions are from `package-lock.json`.

- **React** `(19.3.1)` and **react-dom** `(19.3.1)`
  **Why:** the component model for the customer app and the admin console.
- **react-router** `(8.5.3)`
  **Why:** nested routes with the guards (auth, verified email, KYC, admin).
- **@tanstack/react-query** `(5.108.7)`
  **Why:** server-state caching per feature (`hooks.ts`), with invalidation after money actions.
- **react-hook-form** `(7.93.0)`, **zod** `(4.6.7)` and **@hookform/resolvers** `(7.0.12)`
  **Why:** schema-validated forms for rules, wallets, beneficiaries and KYC; zod also validates the environment config.
- **tailwindcss** `(4.3.5)` and **@tailwindcss/vite** `(4.3.5)`
  **Why:** utility styling with container queries for the responsive layouts.
- **radix-ui** `(1.8.4)`, **shadcn** `(4.24.1)` and **class-variance-authority** `(0.7.1)`
  **Why:** accessible primitives behind `src/components/ui`.
- **lucide-react** `(1.89.0)`
  **Why:** icons.
- **recharts** `(3.11.3)`
  **Why:** the dashboard cash-flow chart ([`CashFlowChart.tsx`](frontend/src/features/dashboard/components/CashFlowChart.tsx)).
- **libphonenumber-js** `(1.13.18)`
  **Why:** phone number validation in the onboarding profile and settings forms.
- **qrcode** `(1.5.4)`
  _TODO: declared in `package.json`, but no file under `src/` imports it. Remove it or document its use._
- **vite** `(8.4.2)`, **typescript** `(6.0.3)`, **vitest** `(4.1.12)` and **eslint** `(10.16.0)`
  **Why:** the build, type-check, test and lint toolchain.

#### Backend

Manifest: [`backend/pyproject.toml`](backend/pyproject.toml). Versions are from [`requirements.txt`](backend/requirements.txt) and [`requirements-dev.txt`](backend/requirements-dev.txt).

- **fastapi** `(0.166.0)` and **uvicorn[standard]** `(0.56.0)`
  **Why:** the async REST API (webhooks `await` provider verification) and the ASGI server.
- **sqlalchemy** `(2.1.10)` and **psycopg[binary]** `(3.3.10)`
  **Why:** ORM and Postgres driver; `with_for_update` row locks keep ledger balances safe.
- **alembic** `(1.20.1)`
  **Why:** versioned schema migrations (`0001`–`0022`).
- **pydantic-settings** `(2.16.4)`
  **Why:** typed settings with validators that block unsafe production configuration.
- **pyjwt** `(2.15.1)`
  **Why:** separate customer and admin access tokens.
- **argon2-cffi** `(25.1.0)`
  **Why:** password hashing.
- **cryptography** `(51.0.1)`
  **Why:** AES-GCM encryption of beneficiary account numbers.
- **httpx** `(0.29.0)`
  **Why:** HTTP client for Paystack, Didit and Brevo.
- **email-validator** `(2.4.0)` and **phonenumbers** `(9.0.45)`
  **Why:** server-side validation of email addresses and phone numbers.
- **pytest** `(9.2.0)`, **ruff** `(0.17.6)`, **mypy** `(2.4.1)` and **httpx2** `(2.18.1)`
  **Why:** tests, linting, type-checking, and the client used by Starlette's `TestClient`.

### 4. Platforms, Hosting & External Providers

- **Frontend hosting: Vercel** ([`vercel.json`](frontend/vercel.json))
  **Why:** static SPA hosting with a rewrite to `index.html`, and the security headers set in config.
- **Backend hosting: Render**
  **Why:** hosts the FastAPI service that the frontend CSP points at. It can also run the payout retry job as a cron. _TODO: no Render config file is committed._
- **Database: PostgreSQL on Neon** (per [`backend/.env.example`](backend/.env.example))
  **Why:** a managed Postgres with a pooled endpoint for the API's connection pool; Postgres row locks and check constraints back the ledger.
- **Email: Brevo** ([`brevo_client.py`](backend/app/integrations/email/brevo_client.py))
  **Why:** a transactional email API for verification codes, security alerts, salary and split receipts, and transfer failures.
- **Payments and payouts: Paystack** ([`paystack.py`](backend/app/integrations/payments/paystack.py), [`payouts/service.py`](backend/app/modules/payouts/service.py))
  **Why:**
  - dedicated virtual accounts for each customer's salary;
  - `charge.success` webhooks for inbound credits;
  - bank listing and name lookup for beneficiaries;
  - transfers for payouts (behind `PAYOUTS_MODE=provider`).
- **KYC and liveness: Didit** ([`didit.py`](backend/app/integrations/kyc/didit.py))
  **Why:** one provider covers Nigerian BVN/NIN database checks and international documents, with liveness. Workflows are configured per method (`DIDIT_WORKFLOW_ID_NG_BVN`, `DIDIT_WORKFLOW_ID_NG_NIN`, `DIDIT_WORKFLOW_ID_INTERNATIONAL`) and verification runs in an embedded `verify.didit.me` frame.

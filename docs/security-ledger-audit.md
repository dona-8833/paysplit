# Security and ledger audit

This inventory was generated from the current FastAPI application and SQLAlchemy models. It is
intentionally explicit about gaps: the repository is still completing FR-24/25/26–28, so a gap
is not represented as a passing control.

## Routes

| Area | Routes | Access/ownership | Sensitive output |
|---|---|---|---|
| Auth | `/api/v1/auth/*` | public or current session; auth service owns user lookup | codes and refresh cookies are write-only |
| Profile | `/api/v1/me/profile`, `/me/onboarding`, `/me/salary-schedule` | verified user; user object is the scope | phone currently has a masked companion |
| Salary | `/api/v1/salary-account` | verified user; `user_id` query scope | full salary account number is intentionally exposed by this route |
| Wallets | `/api/v1/wallets/*` | capability dependency plus `user_id` query | account numbers are masked |
| Beneficiaries | `/api/v1/beneficiaries/*` | capability dependency plus `user_id` query | reveal is a deliberate sensitive route |
| Transactions | `/api/v1/transactions/*` | verified user plus `user_id` query | provider data is not returned wholesale |
| Dashboard | `/api/v1/dashboard/summary` | verified user | salary account block follows salary allowlist |
| Webhooks | `/api/v1/webhooks/*` | provider signature dependency | raw body is not logged |

Gap: there is not yet a startup-enforced access-class registry for every route. Existing
dependencies are the current control and are being migrated to the registry in the next hardening
pass.

## Money writes

| Journal kind | Writer | Idempotency | Transaction link |
|---|---|---|---|
| `wallet_to_salary` | wallet move route | caller idempotency key | transaction record when created |
| `split` / `wallet_allocation` | split engine | execution/rule key | allocation transaction |
| salary/provider payout kinds | provider and salary jobs | provider/payment references | existing salary/payment links |

Gap: a complete static inventory of payout and salary-credit writers requires the FR-18/FR-23
implementation to be present in the checkout; the ledger integrity checker is not yet installed.

## Sensitive data exits

| Data | Current controls | Remaining gap |
|---|---|---|
| Account numbers | salary display and beneficiary reveal are scoped routes; masking helpers now centralised | response-walking middleware is not yet enabled |
| Email/phone | profile responses mask phone; notification log excludes addresses | log redaction filter is not yet installed |
| Tokens/secrets | access tokens are JWT-audience checked; refresh tokens are opaque | SecretStr conversion is pending |
| Webhook bodies | provider handlers verify before processing and redact stored payloads | size middleware is pending |

## Duplicate guards

| Event | Guard |
|---|---|
| Salary payment | provider/reference uniqueness and payment idempotency |
| Split execution | execution idempotency key and source-payment uniqueness |
| Wallet move | idempotency key on the journal |
| Notifications | `(event_key, channel)` unique constraint and `notify()` conflict handling |
| Webhooks | provider event deduplication |

## Controls added in this pass

- canonical masking functions in `app/core/masking.py`;
- request ID and baseline security headers middleware;
- production FastAPI documentation disablement and optional trusted hosts;
- root gitleaks configuration and environment-file ignores;
- this audit inventory.

## Assumptions

- Existing frontend accepts the new `••1234` account-mask format.
- Full salary account numbers remain restricted to the existing salary-account allowlist.
- No database role is available locally to validate `REVOKE` statements or append-only triggers.

## Admin inventory (FR-29)

Before this batch, `modules/admin` contained only empty router, service, repository, schema, and
model stubs. There were no HTTP admin routes, no admin table, and no admin JWT issuer. The existing
refresh-session schema already permitted `principal_type='admin'`, but the customer token decoder
only accepts audience `paysplit-user`.

This batch adds the foundational controls:

| Route | Permission | Status |
|---|---|---|
| `POST /api/v1/admin/auth/sign-in` | public admin authentication | implemented as password/token foundation; MFA and lockout remain |
| `GET /api/v1/admin/me` | admin identity | implemented |

The new `admins` table is migration `0014_admin_identity`. Admin JWTs use a distinct signing secret
and audience `paysplit-admin`; `require_admin` rejects user tokens and inactive admins.

Remaining FR-29–33 work is intentionally explicit: CLI provisioning, invite/reset flows, MFA and
recovery codes, admin refresh-cookie rotation, role permissions, IP allowlisting, overview/user
inspection, salary-pay-in runs, Paystack demo-bank verification, and admin audit activity. Those
belong to the unfinished admin/ops batch and are not represented as completed controls here.

## Frontend

Inventory of the React app (`frontend/src`) taken before the FR-26/27/28 frontend pass, with the
fix for each gap. "Rendered" means shown on screen; "stored" means kept anywhere beyond a
component's own state.

### Sensitive values

| Value | Where it is rendered | Where it is stored | Notes |
|---|---|---|---|
| Full salary account number | `AccountDetailsCard` (dashboard hero, salary account page, Settings › Salary account) and the share text | TanStack Query cache for `GET /salary-account` and the dashboard summary | Allowed by the contract. |
| Full beneficiary account number | `BeneficiaryDetailPage` reveal only | Component state only, cleared after `REVEAL_MS` (30 s); fetched with `cache: "no-store"` | Verified: never in the query cache or a store. |
| Masked account numbers | `MaskedField`, beneficiary table, Move to Salary confirm, transaction detail parties, receipt | Query cache (masked only) | Rendered raw in four places, mixing `******1234` and `••1234`. **Fixed:** one `maskAccount()` helper, always `••1234`. |
| Email | Settings › Profile (read-only field), Settings › Security (masked), change-email dialog, verify-email modal | Query cache (`me`, profile); the verify-email screen gets the address in React Router navigation state (`history.state`) | `history.state` lives in the browser's session history, not storage or the URL. **Left as is (finding):** moving it to memory would lose the address on reload of the verify screen. |
| Phone | Settings › Profile phone input | Query cache (profile) | Not logged; no URL use. |
| Access token | Never rendered | `api-client.ts` module memory only | Cleared on sign-out. **Gap fixed:** a 401 after a failed refresh cleared the token but not the query cache; now both are cleared. |
| Step-up token | Never rendered | Not held: `StepUpProvider` passes it straight into the one request | — |
| Passwords and codes | Form inputs only | React Hook Form state, reset after submit | — |
| Account lookup token | Never rendered | Beneficiary form component state | — |
| Unsubscribe token | Never rendered | In the unsubscribe link's URL (from the email), sent back as a query parameter | Contract design; `Referrer-Policy` keeps it from leaking onward. |
| KYC verification id | Never rendered | `sessionStorage` (`ps_kyc_verification`), this tab only | An opaque id, not a result. **Fixed:** also cleared on sign-out. |

Storage, logging and analytics: no `localStorage` or IndexedDB use; the one `sessionStorage`
key is above. No `console.*` calls in application code and no analytics SDK. **Added:** production
builds drop `console.log`/`console.debug`, and source maps are not published.

### Money mutations and their Idempotency-Key

| Mutation | Before | After |
|---|---|---|
| Run Now (`POST /splits/run-now`) | Own ref in `RunNowModal`, one key per preview token | `useIdempotencyKey`, inputs = preview token |
| Move to Salary Account (`POST /wallets/{id}/move-to-salary`) | Own ref in `MoveFundsModal`, made when the confirm step opens | `useIdempotencyKey`, started when the confirm step opens, inputs = wallet and amount |
| Account closure (`POST /me/closure`) | Own ref in `useRequestClosure`, plus an automatic resend on network error | `useIdempotencyKey`, inputs = the closure body; no silent resend, the user retries with the same key |
| Salary account request, KYC session start | Own refs, one key per attempt | Unchanged (not money); now use the shared key generator |

All three money confirmations keep the key on a network error or 5xx (outcome unknown), replace
it after success or a 4xx, and disable their confirm button while a request is in flight.

### Where transfer, allocation and split statuses are shown

| Place | Before | After |
|---|---|---|
| Transaction history rows, transaction detail, dashboard recent activity | `statusBadge()` in `transactions/labels.ts` | `statusPresentation()` |
| Wallet and beneficiary activity (`HistoryTable`) | Local `TONES` map and capitalised raw status: a retrying transfer showed "Retrying" but a raw `failed` showed red | `statusPresentation()` |
| Split execution list, detail, dashboard partition, Run Now result | `executionBadge()` / `allocationBadge()` in `splits/format.ts`; execution detail also printed `statusWords(raw)` | `statusPresentation()`; pending allocations read "Waiting for the bank" |

Rule: only `successful` is green; `retrying`, `processing` and any uncertain transfer use the
waiting tone and never the word "Failed".

### Backend endpoints behind these screens

| Endpoint | Access | What it exposes |
|---|---|---|
| `GET /me/security-activity` | Signed in; own audit rows only (`target_id` = user) | An allowlist of security actions, worded for the user; IPs masked to the first two octets (or IPv6 groups); audit metadata is never returned; `Cache-Control: no-store`; last 90 days |
| `GET /transactions/{id}/trace` | Verified email; transaction, split, payments and related rows all filtered by owner; 404 otherwise | Stored records only, nothing recalculated: the rule as the split copied it (a deleted rule has its id hidden), ledger postings as "from → to" with account names, payout attempts from the transaction's own timestamps |
| `GET /system/status` | Signed in | `delayed` when at least `PAYOUTS_DELAY_MIN_STUCK` (3) bank transfers have been pending longer than `PAYOUTS_DELAY_AFTER_MINUTES` (30), or when `PAYOUTS_STATUS_OVERRIDE` forces it; cached for 60 s; the message never names the provider |
| `GET /splits/overview` → `unallocated_payments` | As the overview | Each unsplit salary payment with a reason code and message |

Unexpected errors now return `500 INTERNAL_ERROR` with `details.request_id` and the
`X-Request-ID` header, and no internal detail. CORS wraps the security-headers middleware, so the
browser can read both. A caller's `X-Request-ID` is reused only if it is a short plain token.

Not built: `ADMIN_ONLY` (there are no admin routes or roles yet), device names in security
activity (user agents aren't recorded), and per-attempt payout history (no attempts table; bank
transfers aren't sent to a provider yet).

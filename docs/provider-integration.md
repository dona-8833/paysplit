# Provider integration

Provider adapters live under `backend/app/integrations`. Each adapter should
normalize the provider's raw response into internal types and keep credentials
in environment-based secret storage, never in source control.

## Webhook contract (planned)

Webhook endpoints are mounted under `/api/v1/webhooks`. Before processing an
event, verify the provider signature against the unmodified request body, reject
invalid signatures, and deduplicate by provider event ID. Acknowledge only
after durable acceptance; business processing should be retry-safe.

## Normalized statuses (planned)

| Internal status | Meaning |
| --- | --- |
| `pending` | Provider has accepted the request; outcome is not final. |
| `succeeded` | Provider confirmed completion. |
| `failed` | Provider confirmed a terminal failure. |
| `reversed` | A previously completed operation was reversed. |

Actual payload schemas and provider-specific status mappings must be added after
the selected provider contracts are confirmed. The current adapters are
placeholders and must not be used for live transactions.

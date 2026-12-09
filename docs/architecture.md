# Architecture

PaySplit is organized as a React/Vite client and a FastAPI service. The API is
split into business-capability modules under `backend/app/modules`; external
KYC, payment, and email services belong behind adapters in
`backend/app/integrations`.

The API process handles HTTP requests. Scheduled or retryable work belongs in
`backend/app/jobs` and is deployed separately from the API. PostgreSQL schema
changes are managed with Alembic. Provider callbacks enter through the
versioned webhook router and must be authenticated and idempotent before
production use.

This document describes the intended boundaries only; the current repository
contains scaffolding and does not yet implement these flows.

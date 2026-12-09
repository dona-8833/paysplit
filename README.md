# PaySplit

PaySplit is a scaffold for a salary allocation platform with a FastAPI backend,
a React/Vite frontend, and Playwright end-to-end tests.

## Project layout

- `backend/` — API, business modules, provider adapters, and background jobs.
- `frontend/` — existing Vite application and feature-oriented source structure.
- `e2e/` — Playwright browser tests.
- `docs/` — product and technical design documents.

This repository currently contains scaffolding, not a production-ready financial
application. Provider integrations, authentication, payment flows, ledger
posting, and the listed tests still need implementation. Do not use it to move
real funds or store real identity data.

The requested `docs/PaySplit_PRD.docx` was not generated because no PRD source
content was supplied. Add the approved product requirements document there.

## Local development

See [backend/](./backend/) and [frontend/](./frontend/) for the respective
application setup. End-to-end tests are configured independently in [e2e/](./e2e/).

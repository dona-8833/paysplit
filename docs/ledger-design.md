# Ledger design

## Intended account groups

The ledger should use balanced, immutable double-entry postings with amounts in
minor currency units:

- **Assets:** provider clearing, bank settlement, and safeguarded funds.
- **Liabilities:** customer wallet balances and amounts payable to beneficiaries.
- **Income:** explicitly recognized service fees.
- **Expenses:** provider charges and operational adjustments.

## Posting rules

Each journal transaction must balance to zero per currency, reference its
business event, and be protected against duplicate posting with an idempotency
key. Corrections should be new reversing entries, not edits to posted entries.
Unmatched provider activity belongs in a suspense/clearing workflow until
reconciled; it must not be silently discarded.

These are design constraints, not implemented accounting or regulatory advice.
Have the ledger reviewed by qualified finance and compliance professionals
before handling real funds.

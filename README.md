# Al-Hamd Printers Business Management

[![CI](https://github.com/TahubCS/alhamd-printers/actions/workflows/ci.yml/badge.svg)](https://github.com/TahubCS/alhamd-printers/actions/workflows/ci.yml)

A bilingual (English/Urdu) operations application for a printing and packaging business. It replaces disconnected paper records and spreadsheets with one workspace for customer accounts, customer orders and deliveries, invoicing, cheque clearance, raw-material purchasing and inventory, supplier payables, expenses, and worker wages.

> [!IMPORTANT]
> **This repository and its public deployment use demo data only.** The Vercel deployment is a portfolio demonstration filled with seeded, fictional records; none of its customers, invoices, payments, stock levels, expenses or workers are real.
>
> The production application is deployed on-premises at Al-Hamd Printers in **Karachi, Pakistan**. It runs locally on the business's own computer against a **PostgreSQL database in Docker Desktop** on that machine. Real business records stay on that system and are not connected to this repository, the public demo or its database. The only exception is optional: when AI extraction is enabled, a document someone chooses to scan is sent to Google's Gemini API to be read.

| | Public demo | Production (client) |
| --- | --- | --- |
| Where it runs | Vercel | A local computer at the business in Karachi, Pakistan |
| Database | Hosted PostgreSQL with fictional seed data | PostgreSQL in Docker Desktop on the same machine |
| Data | Fictional demo records only | The business's real records |
| Sign-in | Shared demo account shown on the login page (`DEMO_MODE=true`) | Private credentials; `DEMO_MODE` is never enabled |

## The problem and solution

Small print operations need to connect orders and billing with stock, payments, expenses, and workforce advances. When each is tracked separately, balances and operational history become difficult to reconcile. This application provides focused ledgers and workflows around a shared PostgreSQL data model while retaining English and Urdu interfaces for day-to-day use.

## Major features

- **Dashboard** with live receivables, overdue invoices, cheques awaiting clearance, monthly sales and expenses, supplier payables, a six-month sales vs expenses chart, low-stock alerts and overdue follow-ups
- **Customers** with credit limits, opening balances, a running ledger, payments (cash, cheque, bank transfer) and bad-debt status
- **Customer purchase orders** entered by hand or extracted from a photo/PDF with optional AI, tracked through delivery and invoicing
- **Delivery challans** that pre-fill what is still left to deliver on a PO, with printable dispatch notes
- **Invoices** across several invoicing companies, with GST, PDF download, printing, and statuses (pending, partial, paid, overdue, bad debt) derived from the customer's balance
- **Cheques** through received, deposited, cleared or bounced; a bounce reverses the payment exactly once
- **Products** catalog of bag specifications and standard prices
- **Inventory** of raw materials with stock movements, corrections and low-stock alerts
- **Suppliers** with purchase orders, partial or full goods receiving straight into stock, payables and payments
- **Expenses** with categories, payee, payment method and paying bank account, the receipt file stored with each expense (in PostgreSQL, so database backups include it), optional AI receipt reading that also suggests the payee and category and picks up sales tax, a warning before the same bill is entered twice, period views including the July–June financial year, spending by category, search and CSV export
  - Each bill can be marked as a sales tax invoice, with the rate, the tax it contains and the seller's NTN/STRN; the list totals the sales tax for the period and the CSV splits each bill into cost and tax for the accountant
  - A "paid from petty cash" tick box on cash payments, with a petty cash total and filter
  - A change history on every expense and an activity page listing additions, edits and deletions (with the full details of anything deleted) and the signed-in user who made them
- **Wages** with worker ledgers for wages, advances, deductions and adjustments
- **Settings** for invoicing companies (with logos), bank accounts (last four digits only) and expense categories
- **Sign-in** protecting every page and server action
- English (LTR) and Urdu (RTL) throughout, responsive down to phone width, with print styles for invoices, challans and purchase orders

No dashboard totals or performance claims are hard-coded: every figure is computed from the database.

## Technology

- **Framework:** Next.js 16 App Router, React 19, TypeScript
- **UI:** Tailwind CSS 4, shared UI primitives, Lucide icons
- **Data:** PostgreSQL, Prisma ORM and versioned migrations
- **Forms:** React Hook Form and Zod validation
- **Localization:** `next-intl` with locale-aware routing
- **Documents:** React PDF
- **Optional extraction:** Google Gemini API
- **Testing:** Vitest unit tests and integration tests against PostgreSQL; GitHub Actions CI

## Architecture

```text
src/app/[locale]     Locale-scoped routes and route-level UI states
src/components       Feature components and shared layout/UI primitives
src/actions          Server actions for business operations
src/lib              Prisma client, pure finance rules, auth, validation, AI adapters
src/messages         English and Urdu translation catalogs
src/i18n             Locale routing and request configuration
prisma               Data model, migrations, and fictional demo seed
tests                Unit tests (pure rules) and integration tests (server actions + PostgreSQL)
```

Server actions own writes and revalidation, Prisma provides the persistence boundary, and feature components keep forms and tables close to their business domain. Money rules (document totals, GST, invoice status allocation, cheque transitions, stock and wage signs) live in `src/lib/finance.ts` as pure functions, and every balance change happens through atomic increments inside a transaction together with its ledger entry. Locale is part of every application URL (`/en/...` or `/ur/...`); the locale layout sets `lang` and `dir` on the document.

## Local installation

### Prerequisites

- Node.js 20 or newer
- npm
- A PostgreSQL database intended for local development

```bash
git clone https://github.com/TahubCS/alhamd-printers.git
cd alhamd-printers
npm ci
cp .env.example .env
```

Fill in the local values described below, then prepare the database and start the app:

```bash
npm run db:migrate   # apply database migrations
npm run db:seed      # fictional demo data; skipped if the database already has customers
npm run dev
```

On Windows, prefer these `npm run` scripts over `npx prisma ...`: `npx` can fail with "'prisma' is not recognized" when the project path contains spaces.

Open `http://localhost:3000` and sign in with `AUTH_USERNAME` / `AUTH_PASSWORD`. Use the language control in the header to switch between English and Urdu without losing the current section.

The seed only fills an **empty** database, so it can never mix demo records into real data. To rebuild a demo database from scratch, run `npx prisma migrate reset` (this deletes everything in the database it points at).

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string consumed by Prisma |
| `AUTH_SECRET` | Yes | At least 32 random characters used to sign session cookies (`openssl rand -base64 48`) |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | Yes | The sign-in account |
| `DEMO_MODE` | No | `true` shows the demo account on the login page. Only for the public portfolio deployment |
| `GOOGLE_GEMINI_API_KEY` | No | Enables purchase-order and receipt extraction from PDFs and photos |
| `GEMINI_MODEL` | No | Model for the first reading. Default `gemini-3.5-flash-lite` |
| `GEMINI_ESCALATION_MODEL` | No | Model for a second reading when the first fails its checks. Default `gemini-3.8-flash`; `none` disables it |
| `TEST_DATABASE_URL` | No | Disposable database for integration tests. It is wiped on every test run |

Copy `.env.example` and use development-only values. Never commit `.env`, database exports, client documents, API keys, or production connection strings. Core manual entry workflows remain available without the optional AI key.

### How document extraction works

1. The cheap model transcribes the PO or receipt into a fixed JSON schema enforced by the API. The prompt tells it to copy what is printed and leave empty cells empty, never to calculate missing values.
2. Plain code (`src/lib/ai/extraction-checks.ts`) checks the reading: each line's amount against quantity × rate (with or without GST), the lines against the printed grand total, the row count against the last serial number, dates, tax-number formats and anything the model marked unreadable.
3. If an error-level check fails, the stronger model reads the document once more at higher image detail, and the reading with fewer errors is kept. Most documents only ever use the cheap model.
4. The customer is matched by NTN, STRN or email first, then by name with legal suffixes removed, then by phone. Ties are left for the reviewer instead of guessed.
5. Every check result is shown above the review form, and nothing is saved until a person confirms it.
6. Each line can be linked to one of our products. The app suggests one from what staff confirmed on that customer's earlier POs, then from our product code or name printed on the line.
7. Confirming an AI-read PO teaches the app (`src/lib/ai/learned-matches.ts`): the customer name as printed, and which product each printed line or customer item code means. A suggestion staff remove or change is forgotten or corrected. Settings → Learned matches lists everything learned, with a way to forget a wrong match. Hand-typed POs teach nothing.

## Quality checks

```bash
npm run lint
npm run typecheck
npm test        # unit tests; add TEST_DATABASE_URL to also run the integration tests
npm run build
```

Integration tests call the real server actions against a disposable PostgreSQL database (`TEST_DATABASE_URL`, migrated with `npx prisma migrate deploy`). They cover invoice totals and ledgers, payment allocation, concurrent payments, cheque bounces, invoice deletion, PO closing, delivery challans, supplier receiving, stock, wages, products and settings. They are skipped when `TEST_DATABASE_URL` is not set, so they can never touch the database in `.env`.

GitHub Actions runs lint, typecheck, a schema/migration drift check, the demo seed, all tests against a PostgreSQL service, and a production build on every push and pull request.

## Bilingual and RTL support

English and Urdu message catalogs contain exactly the same keys. Urdu activates document-level RTL direction and an Urdu-appropriate font stack; direction-aware spacing and alignment are used for navigation and tables. When adding a feature, add both catalog entries and review it at mobile and desktop widths in both locales.

## Public demo and data privacy

Visitors can explore the Vercel deployment to review the application's interface, bilingual workflows, and responsive behavior. Its records and figures are seeded, fictional, or anonymized demonstration content; they do not represent Al-Hamd Printers’ customers, finances, inventory, workforce, performance, or actual business operations.

The client’s operational installation runs on-premises in Karachi, Pakistan, on a local computer with PostgreSQL running in Docker Desktop. That database is separate from the public demo and is not reachable from it. Do not upload real client documents or enter real customer, payment, employee, or operational information into the Vercel deployment. Screenshots and other portfolio materials must likewise use demonstration data and must not expose private client records.

To set up the demo deployment: point `DATABASE_URL` at an empty demo database, run `npm run db:migrate` and then `npm run db:seed`, and set `DEMO_MODE=true` with a throwaway `AUTH_USERNAME`/`AUTH_PASSWORD` so visitors can sign in. Never enable `DEMO_MODE` on the business installation.

## Production readiness notes

Already in place: sign-in on every page and server action, signed session cookies, server-side recomputation of every total, atomic balance updates, validated state transitions, automated tests and CI.

Still recommended for the business installation: per-user accounts and role-based permissions (the current login is a single shared account), scheduled database backups with restore drills, a change history beyond the Expenses page, monitoring, and a documented data-retention policy. Review the optional AI provider's data-handling terms before submitting any client document.

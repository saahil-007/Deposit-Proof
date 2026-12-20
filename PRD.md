# MoveInSaathi — Product Requirements Document (PRD)

> **Product:** MoveInSaathi  
> **Summary:** A tamper-evident, two-party move-in and move-out flat condition ledger for rental tenancies.  
> **Architecture:** MongoDB · Express · React · Node.js (TypeScript)

---

## 1. Overview

### 1.1 Problem Statement

Tenants routinely pay substantial security deposits before moving into a rental apartment, yet move-in property condition is rarely documented in a structured format trusted by both parties. At move-out, disputes over paint scuffs, plumbing wear, or appliance damage often rely on informal chat threads and unverified screenshots that lack chronology, context, or mutual sign-off.

### 1.2 Solution

MoveInSaathi provides a shared, role-scoped condition ledger for each flat:

- One party creates a flat ledger and invites the counterparty via a one-time expiring token.
- Room fixtures are recorded with a `1–5` condition rating, descriptive notes, and SHA-256 hashed photographic evidence (from camera/file upload or the built-in 72-photo flat evidence pool).
- Every recorded item requires **counterparty attestation or dispute**. Disputed items are resolved by appending a new superseding entry—preserving complete audit history without overwriting or deleting prior records.
- Every state mutation appends to a **SHA-256 hash-chained ledger** persisted in MongoDB.
- After both parties lock move-in and move-out phases, MoveInSaathi computes a cascading condition diff, indicative deposit refund/holdback breakdown, downloadable PDF report with QR verification, and a zero-PII public verification link.

### 1.3 Legal Positioning

MoveInSaathi is an **evidence-documentation aid**, not a legal contract, escrow facility, or substitute for legal counsel. Public verification pages and generated PDFs carry an explicit notice to that effect.

---

## 2. User Roles & Permissions

Roles are scoped per flat (`tenant` or `landlord`). A single user account can participate as a tenant in one flat and a landlord in another.

| Action | Tenant | Landlord | Public Verifier (`/verify/:shareToken`) |
| --- | :---: | :---: | :---: |
| Register & sign in | Yes | Yes | No |
| Create flat & generate counterparty invite | Yes | Yes | No |
| Accept one-time invite as counterparty | Yes | Yes | No |
| Upload photos & record room condition items | Yes | Yes | No |
| Attest or dispute counterparty entries | Yes | Yes | No |
| Append superseding correction to disputed item | Author only | Author only | No |
| Approve `MOVE_IN` / `MOVE_OUT` phase lock | Both required | Both required | No |
| Inspect ledger & run integrity verification | Yes | Yes | Summary via share token |
| Generate/download PDF diff report & receipt | Yes | Yes | Read-only verification |
| Modify or delete existing ledger entries | Never | Never | Never |

---

## 3. Core Functional Scope

### 3.1 Onboarding & Access Control

- Email/password registration and login using `scrypt` password hashing and `HttpOnly` signed JWT cookies.
- Flat creation captures property title, address, tenancy start date, security deposit (stored as integer paise, formatted in `₹`), and creator role.
- One-time counterparty invite links store only SHA-256 token hashes in MongoDB, expire after 7 days, and automatically open `MOVE_IN_OPEN` upon atomic acceptance.

### 3.2 Move-In & Move-Out Inspection Workflow

- **Move-In (`MOVE_IN_OPEN`)**: Either party records room fixtures (`room`, `label`, `condition` `1–5`, `notes`, `0–6` photos). The built-in 72-photo inspection pool provides 30 move-in baseline photos across 6 fixture categories (`Wall Paint`, `Kitchen & Sink`, `Bathroom & Geyser`, `Wardrobe & Floor`, `Balcony & Grille`, `Fan & Main Door`) plus custom device/camera uploads.
- **Attestation & Superseding**: Every `ITEM_RECORDED` entry starts `PENDING` until the counterparty marks it `ATTESTED` or `DISPUTED` (with a required reason). Authors resolve disputes by posting a superseding entry (`supersedesSeq`) rather than editing history.
- **Dual-Party Phase Lock**: Locking requires at least 1 recorded item, 0 `PENDING` items, and approval from both members.
- **Move-Out (`MOVE_OUT_OPEN`)**: Re-assesses the exact items recorded at move-in (no net-new items introduced at move-out). Selecting from the 7 matching post-tenancy after-states per fixture (or uploading fresh photos) updates the live condition diff and deposit impact immediately.

### 3.3 Cascading Condition Analytics & Reporting

The pure analytics module (`shared/diff.ts`) computes live scores across both phases and final reports:

- **Move-In Condition (%)**, **Move-Out Condition (%)**, and **Net Condition Shift (points and %)**
- **Joint Consensus (%)** reflecting attested vs. pending/disputed items
- **Photo Coverage (%)** across recorded entries
- **Indicative Financial Split**: Condition-supported refund vs. under-review holdback (in `₹`), scaled by per-item degradation and dispute/unassessed flags
- **Actionable Conclusion Tier**: `BASELINE_READY`, `MOVE_IN_REVIEW`, `MOVE_OUT_INCOMPLETE`, `FULL_REFUND_SUPPORTED`, `MINOR_WEAR_REVIEW`, `DEDUCTION_JUSTIFIED`, or `DISPUTED_REVIEW_REQUIRED`
- **Report Artifacts**: A4 PDF generated via `pdfkit` with embedded QR verification code, downloadable HMAC-SHA256 signed receipt JSON, and a zero-PII `/verify/:shareToken` page (withholding personal names, emails, and contact details).

---

## 4. State Machine & Route Map

### 4.1 Flat Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> MOVE_IN_OPEN: Counterparty accepts invite
    MOVE_IN_OPEN --> MOVE_IN_LOCKED: Both parties approve lock
    MOVE_IN_LOCKED --> MOVE_OUT_OPEN: Either party starts move-out
    MOVE_OUT_OPEN --> MOVE_OUT_LOCKED: Both parties approve lock
    MOVE_OUT_LOCKED --> CLOSED: Report generated
    CLOSED --> [*]
```

### 4.2 Frontend Routes

| Route | View | Access |
| --- | --- | --- |
| `/` | Landing page & interactive showcase | Public |
| `/register`, `/login` | Authentication | Public |
| `/join/:token` | Invite preview & atomic acceptance | Authenticated / Redirect |
| `/verify/:shareToken` | Read-only zero-PII verification (`demo-12b` built in) | Public |
| `/flats` | Member flats dashboard with pending action counts | Authenticated |
| `/flats/new` | Create flat ledger | Authenticated |
| `/flats/:id` | Flat overview, invite link, and workflow stepper | Flat member |
| `/flats/:id/inspection/:phase` | Move-in / move-out room inspection & photo pool | Flat member |
| `/flats/:id/ledger` | Chronological hash-chain explorer & live verifier | Flat member |
| `/flats/:id/report` | Condition diff table, analytics, PDF & receipt download | Flat member |

---

## 5. System Architecture & Data Model

### 5.1 Layered Project Structure

- **`frontend/`**: React 19 + TypeScript + Vite + Tailwind CSS v4 + TanStack Query client.
- **`backend/`**: Node.js 22 (`--experimental-strip-types` compatible) + Express REST API structured as `routes/ -> controllers/ -> services/ -> storage/` with centralized Zod validation and error handling.
- **`shared/`**: Isomorphic pure TypeScript modules shared by client, server, and tests (`hashchain.ts`, `itemState.ts`, `diff.ts`, `evidencePool.ts`, `validators.ts`, `sha256.ts`, `sampleDemo.ts`).

### 5.2 MongoDB Collections

| Collection | Purpose | Key Indexes |
| --- | --- | --- |
| `users` | Account credentials (`scrypt` hash) | `{ email: 1 }` unique |
| `flats` | Property details, members (max 2), hashed invite, `chainHeadSeq`, `chainHeadHash` | `{ "members.userId": 1 }`, `{ "invite.tokenHash": 1 }` |
| `ledger_entries` | Append-only SHA-256 hash-chained events | `{ flatId: 1, seq: 1 }` unique, `{ flatId: 1, idempotencyKey: 1 }` unique sparse |
| `uploads` | Photo metadata (`sha256`, `mime`, `bytes`, `storageKey`) | `{ flatId: 1, createdAt: -1 }` |
| `reports` | Generated PDF hash, hashed share token, HMAC receipt signature | `{ flatId: 1, createdAt: -1 }`, `{ shareTokenHash: 1 }` unique |
| `stored_files` | Binary photo & PDF payloads when `UPLOAD_STORAGE=mongo`/`auto` | `{ _id: 1 }` |

### 5.3 Hash Chain & Concurrency Rules

- Each entry computes `hash = SHA-256(canonicalJSON({ flatId, seq, type, phase, itemId, actorId, actorRole, payload, prevHash, createdAt }))` using recursively key-sorted JSON.
- Appends execute inside MongoDB transactions (when available) with conditional `chainHeadSeq` matching and bounded jittered retries on write conflict, plus `Idempotency-Key` deduplication.
- Verification checks sequential `seq` continuity, `prevHash` linkage, recomputed entry hashes, flat head consistency, phase-lock ledger alignment, and SHA-256 integrity of every referenced photo binary.

---

## 6. API Surface

All API endpoints live under `/api`, return `{ data }` on success (`200`/`201`) and `{ error: { code, message, details? } }` on error (`400`, `401`, `403`, `404`, `409`, `413`, `415`, `422`, `429`).

- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`, `GET /api/auth/me`
- **Flats & Invites**: `POST /api/flats`, `GET /api/flats`, `GET /api/flats/:id`, `POST /api/flats/:id/invite`, `GET /api/invites/:token`, `POST /api/invites/:token/accept`
- **Uploads**: `POST /api/flats/:id/photos` (multipart, magic-byte checked JPEG/PNG/WebP <= 5 MB), `GET /api/flats/:id/photos/:uploadId`
- **Inspection & Ledger**: `POST /api/flats/:id/entries`, `POST /api/flats/:id/phases/:phase/approve-lock`, `POST /api/flats/:id/phases/move-out/start`, `GET /api/flats/:id/ledger`, `GET /api/flats/:id/items?phase=`, `GET /api/flats/:id/diff`, `GET /api/flats/:id/verify`
- **Reports & Public Verify**: `POST /api/flats/:id/report`, `GET /api/flats/:id/report/pdf`, `GET /api/flats/:id/receipt`, `GET /api/public/verify/:shareToken`, `GET /api/health`

---

## 7. Security & Error Handling

- **Transport & Cookies**: `HttpOnly`, `SameSite=Lax` JWT session cookies (`Secure` in production) plus `Origin`/`Referer` verification on state-changing requests.
- **Injection & Abuse Guards**: Body/query/param sanitization rejecting `$`-prefixed Mongo operators and prototype keys; Express rate limiters on auth (`10/min`), photo uploads (`30/min`), and global `/api` traffic (`100/min`).
- **Upload Safety**: Server-side magic-byte inspection via `file-type` before persistence; opaque UUID storage keys; authenticated member-only file streaming.
- **Graceful Degradation**: Structured React inline validation, optimistic UI rollback on server conflict, and explicit alert states when integrity checks fail or tokens expire.

---

## 8. Known Limitations & Future Work

- **Two-Party Scope**: Each flat supports one tenant and one landlord in v1; multi-tenant roommates or property-manager portfolios require expanding the membership model.
- **Indicative Financial Estimate**: The holdback/refund breakdown is derived proportionally from condition deltas and dispute flags as a structured discussion aid rather than an automated contractor quote or payment escrow.
- **Off-Chain Trust Anchor**: If a database administrator rewrites an entire flat's chain from `seq 1`, integrity divergence is detected by comparing the live head hash against an off-platform HMAC-signed receipt JSON downloaded by either party; external public timestamp anchoring is planned future work.
- **Connectivity**: Live browser sessions require network connectivity for server-side SHA-256 photo upload and ledger append; offline inspection queuing (PWA) is deferred to a later release.

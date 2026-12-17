# Deposit Proof — Product Requirements Document (PRD)

> **Working title:** Deposit Proof
> **Tagline:** A tamper-evident, two-party move-in / move-out condition ledger for rental flats.
> **Stack:** MongoDB · Express · React · Node.js (MERN)
> **Document status:** v1.0 — scope for the assignment submission

---

## Table of Contents

1. [Overview](#1-overview)
2. [Scorecard Mapping](#2-scorecard-mapping)
3. [User Roles & Permissions](#3-user-roles--permissions)
4. [Functional Requirements](#4-functional-requirements)
5. [Pages & Flows](#5-pages--flows)
6. [Data Model](#6-data-model)
7. [Tech / API Rules](#7-tech--api-rules)
8. [Design Style](#8-design-style)
9. [Testing Strategy](#9-testing-strategy)
10. [AI Tool Usage Plan](#10-ai-tool-usage-plan)
11. [GitHub & Documentation Plan](#11-github--documentation-plan)
12. [Independent Understanding (Viva Prep)](#12-independent-understanding-viva-prep)
13. [Milestones](#13-milestones)
14. [Risks & Mitigations](#14-risks--mitigations)
15. [Definition of Done](#15-definition-of-done)

---

## 1. Overview

### 1.1 Problem

Tenants in India routinely pay large security deposits, and move-in condition is rarely documented in a form both sides trust. At move-out, disputes ("that stain was already there", "that wall was freshly painted") come down to one person's word against the other's, with WhatsApp photos as the only evidence. Photos can be edited, deleted, or lack context, and either side can claim the record is fabricated.

### 1.2 Solution

Deposit Proof lets a tenant and a landlord **jointly** document a flat's condition:

- Each room/item is recorded with a condition rating, notes and photos.
- The **other party must attest or dispute** every entry.
- Every action is stored in an **append-only, hash-chained ledger**, so any later edit to history is detectable.
- At move-out the same items are re-assessed, and the app produces a **side-by-side diff report (PDF)** with an integrity stamp and a public verification link.

### 1.3 Goals

| # | Goal | Measure |
|---|------|---------|
| G1 | Produce a trustworthy joint record of flat condition | 100% of ledger entries verifiable by recomputing the hash chain |
| G2 | Make tampering evident | Verification endpoint pinpoints the first broken `seq` |
| G3 | Make disputes easy to resolve | Move-out report shows per-item change, attestation status and photos |
| G4 | Be demonstrable in under 3 minutes | Seeded demo flow + tamper demo script |
| G5 | Be maintainable and well tested | Layered backend, pure hash-chain library, CI with tests and lint |

### 1.4 Non-Goals (explicitly out of scope for v1)

- Payments, escrow or deposit release.
- Legal agreements, e-signatures or rent collection.
- Native mobile apps (responsive web only).
- Real-time sockets, push notifications, SMS/WhatsApp integrations.
- Blockchain / smart contracts. A hash chain gives tamper-evidence without that infrastructure (see [Viva Prep](#12-independent-understanding-viva-prep)).
- Brokers, property-manager multi-flat dashboards (listed as future work).

### 1.5 Legal Positioning (important)

- Deposit Proof is an **evidence aid**, not a legal instrument. The README and report footer must say so.
- Do **not** claim the report is automatically admissible or legally binding. How electronic records are treated in evidence should be checked with a lawyer before any such claim is made.
- The ledger keeps personal data minimal (user IDs, not names or emails, inside entries) to coexist with data-deletion requests.

### 1.6 Assumptions

- Both parties have a smartphone or laptop with a camera and a browser.
- Flats are tracked per tenancy: one tenant and one landlord per flat in v1.
- Money is stored as integer paise and displayed in ₹.

### 1.7 Success Metrics (demo-level)

| Metric | Target |
|--------|--------|
| Time to complete a full move-in flow in demo | < 3 minutes |
| Tamper demo | Edit one DB record → verify returns `valid: false` with correct `firstBrokenSeq` |
| Backend test coverage (services + lib) | ≥ 80% lines; hash-chain module 100% branches |
| p95 API latency on local dev (list endpoints) | < 300 ms with 1,000 ledger entries |

---

## 2. Scorecard Mapping

This table ties every evaluation criterion to a concrete deliverable so nothing is left to chance.

| Criterion | Weight | What earns the marks | Evidence in the repo |
|-----------|-------:|----------------------|----------------------|
| Technical skills & implementation | 25% | Non-trivial MERN: hash-chained append-only ledger, MongoDB transactions, optimistic concurrency, idempotency keys, role-scoped access, file upload with server-side hashing, PDF generation | `server/src/lib/hashchain.js`, `services/ledger.service.js`, `services/report.service.js` |
| Code quality & maintainability | 20% | Layered architecture (routes → controllers → services → models), pure functions for core logic, Zod validation, ESLint + Prettier, small modules, consistent naming | Folder structure in §7.2, lint config, CI badge |
| Problem-solving | 15% | Documented design decisions (ADRs): why hash chain, why canonical JSON, how concurrent appends are handled, how corrections work in an append-only model | `docs/adr/*.md` |
| AI tool usage | 15% | Transparent, verified, *reviewed* AI usage with prompts, accept/reject decisions and how output was validated | `docs/AI_USAGE.md`, commit trailers (§10) |
| Functionality & testing | 10% | Complete happy path + edge cases; unit, integration and component tests; tamper-detection test; concurrency test | `server/tests`, `client/src/**/*.test.jsx`, CI run |
| GitHub repo & documentation | 10% | Clear README, architecture diagram, `.env.example`, seed script, API docs, conventional commits, CI | README, `docs/`, Actions workflow |
| Independent understanding | 5% | Author can explain every design choice without AI help | Viva Prep table (§12) |

---

## 3. User Roles & Permissions

Roles are **scoped per flat**, not global. A single user can be a tenant in one flat and a landlord in another.

### 3.1 Roles

| Role | Description | How assigned |
|------|-------------|--------------|
| **Tenant** | Person renting the flat | Chosen by creator at flat creation, or by invite |
| **Landlord** | Owner/lessor of the flat | Chosen by creator at flat creation, or by invite |
| **Verifier (anonymous)** | Anyone holding a report share link | Share token from a generated report; read-only |

### 3.2 Permission Matrix

| Action | Tenant | Landlord | Verifier | Notes |
|--------|:-----:|:--------:|:--------:|-------|
| Register / login | ✅ | ✅ | ❌ | Global auth |
| Create a flat | ✅ | ✅ | ❌ | Creator picks own role and invites counterparty |
| Invite counterparty | Creator only | Creator only | ❌ | One-time token, 7-day expiry |
| Accept invite | ✅ | ✅ | ❌ | Must take the role the invite specifies |
| View flat, items, ledger | ✅ | ✅ | ❌ | Members only |
| Upload photo | ✅ | ✅ | ❌ | Only while a phase is open |
| Record item (move-in / move-out) | ✅ | ✅ | ❌ | Phase must be open |
| Attest / dispute an entry | ✅ | ✅ | ❌ | **Counterparty of the entry author only** |
| Approve phase lock | ✅ | ✅ | ❌ | Both parties must approve |
| Start move-out phase | ✅ | ✅ | ❌ | Requires move-in locked |
| Verify chain integrity | ✅ | ✅ | ✅ (via report link) | Public endpoint is limited and read-only |
| Generate report | ✅ | ✅ | ❌ | Requires move-out locked |
| Download receipt (head hash) | ✅ | ✅ | ✅ (via report link) | Contains no personal data |
| Edit or delete a ledger entry | ❌ | ❌ | ❌ | **Never**; corrections are new entries |

---

## 4. Functional Requirements

Priorities use MoSCoW. Each requirement has an ID that tests and commits reference (e.g. `feat(ledger): append entry [FR-12]`).

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-1 | Register, login, logout, and fetch current user | Must |
| FR-2 | Create a flat with title, address, tenancy start date and deposit amount | Must |
| FR-3 | Invite counterparty via one-time link; counterparty joins with the opposite role | Must |
| FR-4 | Record an item (room, label, condition 1–5, notes, 0–6 photos) during move-in | Must |
| FR-5 | Server-side photo upload with SHA-256 hashing, MIME/magic-byte validation and size limit | Must |
| FR-6 | Every state change appends a hash-chained ledger entry; entries are immutable | Must |
| FR-7 | Counterparty attests or disputes each recorded item entry (with comment on dispute) | Must |
| FR-8 | Correct a mistake by appending a new entry that supersedes an earlier one | Must |
| FR-9 | Both parties approve phase lock; lock requires every item to be attested or disputed (no pending) | Must |
| FR-10 | Start move-out phase; re-assess existing items only (no new items at move-out) | Must |
| FR-11 | Move-out diff: per item change (improved / unchanged / degraded / not assessed) | Must |
| FR-12 | Chain integrity verification endpoint recomputing every hash and photo hash | Must |
| FR-13 | Generate PDF report with diff, disputes, head hash and verification link | Must |
| FR-14 | Public read-only verification page by share token | Should |
| FR-15 | Idempotent append via `Idempotency-Key` header | Should |
| FR-16 | Downloadable receipt JSON (head seq/hash) signed with server HMAC | Should |
| FR-17 | Dev-only tamper demo script | Should |
| FR-18 | Pagination and filtering on ledger and flats list | Should |
| FR-19 | Email notifications for invites and attestation requests | Could |
| FR-20 | Multi-flat property-manager dashboard | Won't (v1) |

---

## 5. Pages & Flows

### 5.1 Route Map

| Route | Page | Auth | Purpose |
|-------|------|:----:|---------|
| `/` | Landing | Public | Explain the product, CTA to register |
| `/register` | Register | Public | Create account |
| `/login` | Login | Public | Sign in |
| `/flats` | Flats Dashboard | Member | List flats with status chips and pending actions |
| `/flats/new` | Create Flat | Member | Flat details, choose role, generate invite |
| `/join/:token` | Accept Invite | Member | Preview invite, accept, become counterparty |
| `/flats/:id` | Flat Overview | Flat member | Status, parties, progress stepper, next action |
| `/flats/:id/inspection/:phase` | Inspection | Flat member | Add items, attest/dispute, lock (`phase` = `move-in` or `move-out`) |
| `/flats/:id/ledger` | Ledger Explorer | Flat member | Chronological entries, hashes, verify button |
| `/flats/:id/report` | Report | Flat member | Diff view, generate/download PDF, share link |
| `/verify/:shareToken` | Public Verification | Public | Read-only report summary + live integrity check |
| `*` | Not Found | Public | Friendly 404 |

### 5.2 Core Flow — End to End

```mermaid
flowchart TD
    A[Register / Login] --> B[Create flat]
    B --> C[Generate invite link]
    C --> D[Counterparty accepts invite]
    D --> E[Move-in inspection open]
    E --> F[Record item: room, condition, notes, photos]
    F --> G{Counterparty reviews}
    G -- Attest --> H[Item attested]
    G -- Dispute --> I[Item disputed with comment]
    I --> J[Author appends corrected entry]
    J --> G
    H --> K{All items reviewed?}
    K -- No --> F
    K -- Yes --> L[Both approve lock]
    L --> M[Move-in locked]
    M --> N[Tenancy period]
    N --> O[Start move-out inspection]
    O --> P[Re-assess each existing item]
    P --> Q[Counterparty attests / disputes]
    Q --> R[Both approve lock]
    R --> S[Move-out locked]
    S --> T[Generate diff report PDF + share link]
    T --> U[Anyone verifies integrity via link]
```

### 5.3 Flat Status State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> MOVE_IN_OPEN: counterparty joins
    MOVE_IN_OPEN --> MOVE_IN_LOCKED: both approve lock
    MOVE_IN_LOCKED --> MOVE_OUT_OPEN: either party starts move-out
    MOVE_OUT_OPEN --> MOVE_OUT_LOCKED: both approve lock
    MOVE_OUT_LOCKED --> CLOSED: report generated
    CLOSED --> [*]
```

| Status | Allowed actions |
|--------|-----------------|
| `DRAFT` | Edit flat details (creator), create/revoke invite |
| `MOVE_IN_OPEN` | Record items, upload photos, attest/dispute, approve lock |
| `MOVE_IN_LOCKED` | Read only; start move-out |
| `MOVE_OUT_OPEN` | Re-assess items, attest/dispute, approve lock |
| `MOVE_OUT_LOCKED` | Read only; generate report |
| `CLOSED` | Read only; report downloads and verification |

> Status lives on the flat document for fast queries, but it is **derived from and consistent with** ledger entries (`PHASE_LOCKED`, etc.). The verification endpoint also checks that the flat status matches the ledger.

### 5.4 Recording and Attesting an Entry (Sequence)

```mermaid
sequenceDiagram
    actor T as Tenant
    actor L as Landlord
    participant API as Express API
    participant SVC as Ledger Service
    participant DB as MongoDB

    T->>API: POST /flats/:id/photos (multipart)
    API->>API: Validate MIME + magic bytes, compute SHA-256
    API->>DB: Insert upload record
    API-->>T: 201 {uploadId, sha256}

    T->>API: POST /flats/:id/entries (Idempotency-Key)
    API->>SVC: appendEntry(type=ITEM_RECORDED)
    SVC->>DB: Start transaction
    SVC->>DB: Read chainHead (seq, hash)
    SVC->>SVC: hash = SHA256(canonicalJSON(entry + prevHash))
    SVC->>DB: Insert ledger entry (unique flatId+seq)
    SVC->>DB: Update chainHead
    SVC->>DB: Commit
    API-->>T: 201 entry

    L->>API: POST /flats/:id/entries (ATTESTATION, targetSeq)
    API->>SVC: Verify actor is not the target author
    SVC->>DB: Append ATTESTATION entry
    API-->>L: 201 entry
```

### 5.5 Key Screen Wireframes (ASCII)

**Inspection page (mobile-first)**

```
┌──────────────────────────────────────────┐
│ ← Flat 12B, Andheri      [MOVE-IN OPEN]  │
├──────────────────────────────────────────┤
│ Progress: ████████░░░░  8 / 12 reviewed  │
├──────────────────────────────────────────┤
│ LIVING ROOM                              │
│ ┌──────────────────────────────────────┐ │
│ │ Wall paint — GOOD (4)                │ │
│ │ [img][img]                           │ │
│ │ "Minor scuff near door"              │ │
│ │ Recorded by You · ✔ Attested by      │ │
│ │ Landlord · #14 · 3f9a…c21            │ │
│ └──────────────────────────────────────┘ │
│ ┌──────────────────────────────────────┐ │
│ │ Ceiling fan — FAIR (3)               │ │
│ │ Recorded by Landlord · ⏳ Pending     │ │
│ │ [Attest]  [Dispute…]                 │ │
│ └──────────────────────────────────────┘ │
│ [+ Add item]                             │
├──────────────────────────────────────────┤
│ [ Approve lock (4 items pending) ]       │
└──────────────────────────────────────────┘
```

**Move-out diff report**

```
┌──────────────────────────────────────────────────────────────┐
│ ITEM            MOVE-IN        MOVE-OUT       CHANGE         │
├──────────────────────────────────────────────────────────────┤
│ Wall paint      GOOD (4)       POOR (2)       ▼ DEGRADED -2  │
│                 [img]          [img]          ⚠ Disputed     │
│ Ceiling fan     FAIR (3)       FAIR (3)       = UNCHANGED    │
│ Geyser          GOOD (4)       —              ? NOT ASSESSED │
├──────────────────────────────────────────────────────────────┤
│ Integrity: ✅ VALID · 47 entries · head 9be1…77a             │
│ Verify: https://<host>/verify/<token>                        │
└──────────────────────────────────────────────────────────────┘
```

### 5.6 Edge Cases the UI Must Handle

| Scenario | Expected behaviour |
|----------|--------------------|
| Counterparty never joins | Flat stays `DRAFT`; invite can be regenerated; old token invalidated |
| Author tries to attest own entry | Blocked (403); button hidden |
| Item disputed | Author can append a corrected entry (supersedes); counterparty reviews again |
| Lock attempted with pending items | Blocked with list of pending items |
| Both clicks "Create entry" twice (double tap) | Idempotency key returns the original entry |
| Two parties append at the same moment | One succeeds, other retries automatically (conflict handled server-side) |
| Photo too large or wrong type | Clear error; nothing uploaded |
| Chain verification fails | Red banner with first broken `seq`; report generation disabled |
| Expired or used invite | Friendly error with instructions |

---

## 6. Data Model

MongoDB with Mongoose. Collections: `users`, `flats`, `ledger_entries`, `uploads`, `reports`.

### 6.1 Entity Relationships

```mermaid
erDiagram
    USER }o--o{ FLAT : "member of (tenant or landlord)"
    FLAT ||--o{ LEDGER_ENTRY : "append-only history"
    FLAT ||--o{ UPLOAD : "photos"
    FLAT ||--o{ REPORT : "generates"
    USER ||--o{ LEDGER_ENTRY : "authors"
    LEDGER_ENTRY }o--o{ UPLOAD : "references"
```

### 6.2 `users`

| Field | Type | Rules |
|-------|------|-------|
| `_id` | ObjectId | PK |
| `name` | String | Required, 2–80 chars |
| `email` | String | Required, lowercase, **unique index** |
| `passwordHash` | String | bcrypt (cost 12) or argon2; never returned |
| `createdAt`, `updatedAt` | Date | Timestamps |

### 6.3 `flats`

| Field | Type | Rules |
|-------|------|-------|
| `_id` | ObjectId | PK |
| `title` | String | Required, e.g. "Flat 12B, Sea View" |
| `address` | String | Required |
| `tenancyStartDate` | Date | Required |
| `depositAmountPaise` | Number (int) | ≥ 0; integer paise to avoid float errors |
| `members` | Array<{ `userId`, `role` }> | `role` ∈ `tenant`/`landlord`; max 2; unique role per flat |
| `status` | String enum | `DRAFT`, `MOVE_IN_OPEN`, `MOVE_IN_LOCKED`, `MOVE_OUT_OPEN`, `MOVE_OUT_LOCKED`, `CLOSED` |
| `invite` | `{ tokenHash, role, expiresAt, usedAt }` | Token stored hashed; raw token shown once |
| `lockApprovals` | `{ moveIn: [userId], moveOut: [userId] }` | Tracks who approved each lock |
| `chainHead` | `{ seq: Number, hash: String }` | Updated atomically with each append |
| `createdBy` | ObjectId → users | |
| `createdAt`, `updatedAt` | Date | |

**Indexes:** `{ "members.userId": 1 }`, `{ "invite.tokenHash": 1 }` (sparse).

### 6.4 `ledger_entries` (append-only)

| Field | Type | Rules |
|-------|------|-------|
| `_id` | ObjectId | PK |
| `flatId` | ObjectId → flats | Required |
| `seq` | Number (int) | Starts at 1, increments by 1 per flat; **unique with `flatId`** |
| `type` | String enum | `FLAT_CREATED`, `PARTY_JOINED`, `ITEM_RECORDED`, `ATTESTATION`, `PHASE_LOCK_APPROVED`, `PHASE_LOCKED` |
| `phase` | String enum | `MOVE_IN`, `MOVE_OUT`, or `null` for non-phase entries |
| `itemId` | ObjectId | Present for item-related entries; minted on an item's first `ITEM_RECORDED` |
| `actorId` | ObjectId → users | `null` for system-generated entries |
| `actorRole` | String | `tenant`, `landlord`, `system` |
| `payload` | Object | Shape depends on `type` (see 6.5) |
| `prevHash` | String (64 hex) | Previous entry's `hash`; genesis uses 64 zeros |
| `hash` | String (64 hex) | SHA-256 of canonical JSON (see 6.6) |
| `idempotencyKey` | String | Optional; **unique sparse with `flatId`** |
| `createdAt` | Date | Server-set; never client-supplied |

**Indexes:** `{ flatId: 1, seq: 1 }` unique, `{ flatId: 1, itemId: 1, seq: 1 }`, `{ flatId: 1, idempotencyKey: 1 }` unique sparse.

**Immutability enforcement:**
- Mongoose pre-hooks reject `update*`, `replaceOne`, `delete*`, `remove` on this model.
- The model is only reachable through `ledger.service.js`.
- Because anyone with raw DB access can still bypass app code, **tamper-evidence comes from the hash chain, not from the app layer** (see receipts in 6.8).

### 6.5 Payload Shapes

| `type` | `payload` fields |
|--------|------------------|
| `FLAT_CREATED` | `title`, `address`, `tenancyStartDate`, `depositAmountPaise`, `creatorRole` |
| `PARTY_JOINED` | `role` |
| `ITEM_RECORDED` | `room`, `label`, `condition` (1–5), `notes`, `photos[]` (`{ uploadId, sha256, mime, bytes }`), `supersedesSeq` (optional) |
| `ATTESTATION` | `targetSeq`, `decision` (`ATTESTED` or `DISPUTED`), `comment` (required if disputed) |
| `PHASE_LOCK_APPROVED` | `phase` |
| `PHASE_LOCKED` | `phase`, `itemCount`, `approvedBy[]` |

Condition scale:

| Value | Label |
|------:|-------|
| 5 | Excellent / new |
| 4 | Good |
| 3 | Fair |
| 2 | Poor |
| 1 | Damaged |

### 6.6 Hash Chain Specification

```mermaid
flowchart LR
    E1["seq 1 · FLAT_CREATED<br/>prevHash = 000…0<br/>hash = h1"] --> E2["seq 2 · PARTY_JOINED<br/>prevHash = h1<br/>hash = h2"]
    E2 --> E3["seq 3 · ITEM_RECORDED<br/>prevHash = h2<br/>hash = h3"]
    E3 --> E4["seq 4 · ATTESTATION<br/>prevHash = h3<br/>hash = h4"]
    E4 --> E5["…"]
```

**Rules**

- `hash = SHA-256( canonicalJSON({ flatId, seq, type, phase, itemId, actorId, actorRole, payload, prevHash, createdAt }) )`, hex encoded.
- **Canonical JSON:** UTF-8, object keys sorted recursively, no whitespace, `undefined` omitted, dates as ISO-8601 with milliseconds (`toISOString()`), numbers as integers where possible.
- Photos are bound into the chain via their `sha256`; the verifier also re-hashes stored files.
- `seq` must equal `previous.seq + 1`; `prevHash` must equal `previous.hash`.
- Implemented as pure functions in `server/src/lib/hashchain.js` (`canonicalize`, `computeHash`, `verifyChain`) so they can be unit tested without a database.

**Verification algorithm**

1. Load entries by `seq` ascending, in batches.
2. For each entry: check `seq` continuity, `prevHash` linkage and recomputed `hash`.
3. Check `flat.chainHead` equals the last entry.
4. Re-hash each referenced photo from storage and compare to the recorded `sha256`.
5. Check flat `status` is consistent with the ledger (e.g. `MOVE_IN_LOCKED` requires a `PHASE_LOCKED` entry).
6. Return `{ valid, checkedEntries, firstBrokenSeq, reason, headSeq, headHash }`.

### 6.7 Derived Item State (not stored)

Item state is computed by a pure reducer `buildItemStates(entries)`:

- Group `ITEM_RECORDED` by `itemId` and phase; the entry that is not superseded is the **current** one.
- Attach the latest `ATTESTATION` targeting the current entry: `PENDING` (none), `ATTESTED`, `DISPUTED`.
- A superseding entry resets status to `PENDING` for the new entry.

Diff classification (`diffPhases(moveInStates, moveOutStates)`):

| Condition | Result |
|-----------|--------|
| Move-out current entry missing | `NOT_ASSESSED` |
| `moveOut.condition < moveIn.condition` | `DEGRADED` (with delta) |
| `moveOut.condition === moveIn.condition` | `UNCHANGED` |
| `moveOut.condition > moveIn.condition` | `IMPROVED` |
| Either side `DISPUTED` | flagged `hasDispute: true` (shown in report) |

### 6.8 `uploads`

| Field | Type | Rules |
|-------|------|-------|
| `_id` | ObjectId | PK |
| `flatId` | ObjectId | Required |
| `uploaderId` | ObjectId | Required |
| `storageKey` | String | Opaque path/key in the storage adapter |
| `sha256` | String | Computed **server-side** from received bytes |
| `mime` | String | `image/jpeg`, `image/png`, `image/webp` only |
| `bytes` | Number | ≤ 5 MB |
| `exifTakenAt` | Date | Optional, informational and labelled "untrusted" |
| `usedInSeq` | Number | Set when referenced by an entry |
| `createdAt` | Date | |

Storage uses an adapter interface (`put`, `get`, `exists`) with a `LocalDiskStorage` default and an optional Cloudinary/S3 adapter. Photos are served only through authenticated routes.

### 6.9 `reports`

| Field | Type | Rules |
|-------|------|-------|
| `_id` | ObjectId | PK |
| `flatId` | ObjectId | Required |
| `generatedBy` | ObjectId | Required |
| `headSeq`, `headHash` | Number, String | Chain state at generation time |
| `pdfSha256` | String | Hash of generated PDF |
| `shareTokenHash` | String | Token stored hashed |
| `shareExpiresAt` | Date | Default 30 days |
| `receiptSignature` | String | HMAC-SHA256 over `{ flatId, headSeq, headHash, generatedAt }` using `RECEIPT_SECRET` |
| `createdAt` | Date | |

### 6.10 Why Hash Chain Alone Is Not Enough (and what v1 does about it)

A person with full DB access could rewrite the entire chain consistently. v1 mitigates this with:

- **Receipts:** at each phase lock, both parties can download a receipt (head seq, head hash, HMAC signature). Later verification compares the live chain against their copy.
- **HMAC signature** by a server secret not stored in the database.
- **Future work:** anchor head hashes externally (email to both parties, public timestamping service).

---

## 7. Tech / API Rules

### 7.1 Stack

| Layer | Choice | Notes |
|-------|--------|-------|
| Runtime | Node.js 20 LTS | |
| API | Express | Layered architecture |
| Database | MongoDB (Atlas free tier) + Mongoose | Replica set required for transactions (Atlas provides it) |
| Validation | Zod | Request body, params, query |
| Auth | JWT in `httpOnly`, `Secure`, `SameSite=Lax` cookie | 1-hour expiry; bcrypt/argon2 hashing |
| Uploads | multer (memory) → storage adapter | Magic-byte check with `file-type` |
| PDF | pdfkit (+ `qrcode` for verification QR) | Server-side generation |
| Security | helmet, cors allow-list, express-rate-limit | |
| Logging | pino + request IDs | |
| Frontend | React 18 + Vite + React Router | |
| Data fetching | TanStack Query | Caching, retries, optimistic UI |
| Forms | React Hook Form + Zod resolver | |
| Styling | Tailwind CSS | Tokens in §8 |
| Testing | Vitest/Jest, Supertest, mongodb-memory-server (replica set), React Testing Library, Playwright (one smoke test) | |
| Tooling | ESLint, Prettier, Husky + lint-staged, GitHub Actions | |

### 7.2 Repository Structure

```text
deposit-proof/
├── README.md
├── prd.md
├── docs/
│   ├── ARCHITECTURE.md
│   ├── AI_USAGE.md
│   ├── API.md
│   └── adr/
│       ├── 0001-hash-chained-ledger.md
│       ├── 0002-canonical-json-hashing.md
│       ├── 0003-optimistic-concurrency-and-transactions.md
│       └── 0004-corrections-as-superseding-entries.md
├── client/
│   ├── src/
│   │   ├── api/            # fetch wrappers + query hooks
│   │   ├── components/     # ui primitives + domain components
│   │   ├── features/       # auth, flats, inspection, ledger, report
│   │   ├── pages/
│   │   ├── routes/
│   │   └── lib/
│   └── tests/
├── server/
│   ├── src/
│   │   ├── config/         # env, db
│   │   ├── lib/            # hashchain.js, itemState.js, diff.js (pure)
│   │   ├── middleware/     # auth, validate, rateLimit, error
│   │   ├── models/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── services/       # ledger, flat, upload, report, auth
│   │   ├── storage/        # local + cloud adapters
│   │   └── app.js, server.js
│   ├── scripts/            # seed.js, tamper-demo.js
│   └── tests/
├── .github/workflows/ci.yml
├── .env.example
└── package.json            # workspaces
```

### 7.3 Layering Rules

- **Routes** only map paths to controllers and attach middleware.
- **Controllers** parse validated input and shape HTTP responses; no business logic.
- **Services** hold business rules and are the only layer touching models.
- **`lib/`** contains pure functions with no I/O (hashing, reducing, diffing).
- No controller imports a model; no service imports `req`/`res`.

### 7.4 API Conventions

- Base path `/api`, JSON only, UTF-8.
- Success: `200/201` with `{ data, meta? }`.
- Errors: `{ error: { code, message, details? } }` with consistent codes.
- Pagination: `?limit=` (default 25, max 100) and `?after=<seq>` for ledger.
- All mutations that append to the ledger accept an `Idempotency-Key` header.
- Dates in ISO-8601 UTC. Money in integer paise.

| HTTP | Meaning in this API |
|-----:|---------------------|
| 400 | Validation failure |
| 401 | Not authenticated |
| 403 | Authenticated but not allowed (wrong role/not a member/author attesting own entry) |
| 404 | Resource not found, or not visible to the caller |
| 409 | State conflict (phase not open, concurrent append exhausted retries, duplicate email) |
| 413 / 415 | Upload too large / unsupported type |
| 422 | Business rule violation (e.g. lock with pending items) |
| 429 | Rate limited |

### 7.5 Endpoints

**Auth**

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| POST | `/api/auth/register` | — | Create account |
| POST | `/api/auth/login` | — | Sign in, set cookie |
| POST | `/api/auth/logout` | ✅ | Clear cookie |
| GET | `/api/auth/me` | ✅ | Current user |

**Flats and invites**

| Method | Path | Auth/Role | Description |
|--------|------|-----------|-------------|
| POST | `/api/flats` | ✅ | Create flat (appends `FLAT_CREATED`) |
| GET | `/api/flats` | ✅ | List caller's flats with pending-action counts |
| GET | `/api/flats/:id` | Member | Flat details and status |
| POST | `/api/flats/:id/invite` | Creator | Generate (or regenerate) invite link |
| POST | `/api/invites/:token/accept` | ✅ | Join as counterparty (appends `PARTY_JOINED`, opens move-in) |

**Photos**

| Method | Path | Auth/Role | Description |
|--------|------|-----------|-------------|
| POST | `/api/flats/:id/photos` | Member | Upload one photo; returns `{ uploadId, sha256 }` |
| GET | `/api/flats/:id/photos/:uploadId` | Member | Stream image |

**Ledger and inspection**

| Method | Path | Auth/Role | Description |
|--------|------|-----------|-------------|
| POST | `/api/flats/:id/entries` | Member | Append `ITEM_RECORDED` or `ATTESTATION` (type in body) |
| POST | `/api/flats/:id/phases/:phase/approve-lock` | Member | Approve lock; server appends `PHASE_LOCKED` when both approved |
| POST | `/api/flats/:id/phases/move-out/start` | Member | Start move-out (requires move-in locked) |
| GET | `/api/flats/:id/ledger` | Member | Paginated raw entries |
| GET | `/api/flats/:id/items?phase=` | Member | Derived item states |
| GET | `/api/flats/:id/diff` | Member | Move-in vs move-out diff |
| GET | `/api/flats/:id/verify` | Member | Full chain verification result |

**Reports and public verification**

| Method | Path | Auth/Role | Description |
|--------|------|-----------|-------------|
| POST | `/api/flats/:id/report` | Member | Generate report; returns metadata + share link |
| GET | `/api/flats/:id/report/pdf` | Member | Download latest PDF |
| GET | `/api/flats/:id/receipt` | Member | Signed receipt JSON |
| GET | `/api/public/verify/:shareToken` | — | Read-only summary + live verification (no emails, limited photos) |

### 7.6 Concurrency, Atomicity and Idempotency Rules

- Appending an entry runs inside a **MongoDB transaction**: read `chainHead` → compute entry → insert (unique `{flatId, seq}`) → update `chainHead` conditional on the expected `seq`.
- On a duplicate-key or write-conflict error, retry up to 3 times with jittered backoff, then return `409`.
- `Idempotency-Key` (client UUID) is stored on the entry; a repeated key returns the existing entry with `200`.
- Photo uploads are stored first; entries may reference only uploads that belong to the same flat and uploader. Unreferenced uploads older than 24h are eligible for cleanup.
- Lock approval is idempotent per user. The system appends `PHASE_LOCKED` exactly once, inside the same transaction as the second approval.

### 7.7 Business Rules

| Rule | Enforcement |
|------|-------------|
| Only members can read a flat | Membership middleware; return 404 for non-members |
| Attester must differ from entry author | Service check against target entry's `actorId` |
| Phase must be open to record or attest | Service check on flat status |
| No new items at move-out | `itemId` must exist from move-in |
| Lock requires ≥ 1 item and no `PENDING` items | Reducer + service check (422 with pending list) |
| Disputed items may still be locked | They appear as unresolved in the report |
| Photos per entry ≤ 6; each ≤ 5 MB | Zod + multer limits |
| Corrections never mutate | New `ITEM_RECORDED` with `supersedesSeq` |

### 7.8 Security Requirements

- Passwords hashed with bcrypt/argon2; minimum length 8; generic login errors.
- JWT in httpOnly cookie, `SameSite=Lax`; state-changing requests also check the `Origin` header against the allow-list.
- Invite and share tokens: 32 random bytes, stored as SHA-256 hashes, shown once.
- Rate limits: auth 10/min/IP, uploads 30/min/user, global 100/min/IP.
- All inputs validated with Zod; Mongo operators stripped (`express-mongo-sanitize` or schema-level rejection of `$` keys).
- Uploads: allow-list MIME, verify magic bytes, random storage keys, no user-controlled paths.
- Secrets only in environment variables; `.env.example` committed, `.env` ignored.
- OWASP Top 10 checklist reviewed and recorded in `docs/ARCHITECTURE.md`.

### 7.9 Environment Variables

| Variable | Purpose |
|----------|---------|
| `PORT` | API port |
| `MONGODB_URI` | Mongo connection string (replica set) |
| `JWT_SECRET` | JWT signing key |
| `RECEIPT_SECRET` | HMAC key for receipts |
| `CLIENT_ORIGIN` | Allowed CORS/Origin |
| `STORAGE_DRIVER` | `local` or `cloudinary` |
| `UPLOAD_DIR` | Directory for local driver |
| `APP_BASE_URL` | Used for share and verification links |

### 7.10 NPM Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Run client and server concurrently |
| `npm run seed` | Create demo users, a flat and a sample ledger |
| `npm run test` | All tests |
| `npm run lint` | ESLint + Prettier check |
| `npm run demo:tamper` | **Dev only.** Mutate a ledger entry directly to demonstrate failed verification (refuses to run when `NODE_ENV=production`) |

### 7.11 Non-Functional Requirements

| Area | Requirement |
|------|-------------|
| Performance | Ledger and item endpoints p95 < 300 ms at 1,000 entries; verification streams in batches |
| Reliability | Transactions for all appends; idempotent retries safe |
| Accessibility | WCAG 2.1 AA contrast, keyboard navigation, labelled inputs, alt text for photos |
| Privacy | No names/emails in ledger payloads; public verification hides personal data; photos behind auth |
| Observability | Structured logs with request IDs; `/api/health` endpoint |
| Browser support | Latest Chrome, Safari, Firefox, Edge; mobile Safari and Chrome |

---

## 8. Design Style

### 8.1 Principles

- **Trustworthy and calm:** the product handles disputes, so the UI should feel neutral, clear and official, not playful.
- **Mobile-first:** inspection happens in the flat, on a phone camera.
- **Status is always visible:** every item and flat shows its state at a glance.
- **Evidence-forward:** hashes and timestamps are available but tucked behind a "details" affordance, not shouting.

### 8.2 Design Tokens

| Token | Value | Use |
|-------|-------|-----|
| `--color-primary` | `#1F4E79` | Primary actions, links |
| `--color-primary-contrast` | `#FFFFFF` | Text on primary |
| `--color-surface` | `#FFFFFF` | Cards |
| `--color-bg` | `#F5F7FA` | Page background |
| `--color-text` | `#1A2233` | Body text |
| `--color-muted` | `#5B6677` | Secondary text |
| `--color-success` | `#1B7F4C` | Attested, valid |
| `--color-warning` | `#B26A00` | Pending |
| `--color-danger` | `#B3261E` | Disputed, invalid |
| `--color-border` | `#D8DEE8` | Dividers |
| Radius | `8px` cards, `6px` inputs | |
| Spacing scale | 4 / 8 / 12 / 16 / 24 / 32 px | |
| Font | Inter (system fallback) | Base 16px, line-height 1.5 |

### 8.3 Status Chips

| State | Colour | Icon | Text |
|-------|--------|------|------|
| Pending | Warning | ⏳ | Pending review |
| Attested | Success | ✔ | Attested |
| Disputed | Danger | ⚠ | Disputed |
| Locked | Primary | 🔒 | Locked |
| Valid chain | Success | ✔ | Integrity valid |
| Broken chain | Danger | ✖ | Integrity failed at #N |

Status is never conveyed by colour alone; each chip carries an icon and text.

### 8.4 Components

| Component | Notes |
|-----------|-------|
| `StatusChip` | Variants in 8.3 |
| `ConditionRating` | 1–5 selector with labels, large touch targets (≥ 44px) |
| `PhotoPicker` | `<input type="file" accept="image/*" capture="environment">`, preview, remove, progress |
| `ItemCard` | Room, label, condition, photos, author, attestation state, entry number |
| `LedgerRow` | Seq, type, actor role, timestamp, truncated hash with copy button |
| `ProgressStepper` | Draft → Move-in → Locked → Move-out → Locked → Report |
| `DiffTable` | Side-by-side with change indicators |
| `IntegrityBanner` | Green/red verification result with details |
| `ConfirmDialog` | For irreversible actions (lock approval) |
| `EmptyState`, `Skeleton`, `ErrorBoundary`, `Toast` | Standard feedback |

### 8.5 UX Rules

- Irreversible actions (approve lock) always require confirmation and explain consequences.
- Show loading skeletons and optimistic updates for attestations, with rollback on error.
- Forms validate inline and keep entered data on error.
- Every list has an empty state with a next-step CTA.
- Copy tone: plain, neutral, no legal jargon; the report footer states it is an evidence aid.

---

## 9. Testing Strategy

### 9.1 Test Pyramid

| Level | Tooling | What to cover |
|-------|---------|---------------|
| Unit (pure) | Vitest/Jest | `canonicalize`, `computeHash`, `verifyChain`, `buildItemStates`, `diffPhases`, validators |
| Integration (API + DB) | Supertest + mongodb-memory-server (replica set) | Auth, flats, invites, entries, locks, verify, report, permissions |
| Component | React Testing Library | `ItemCard`, `ConditionRating`, `DiffTable`, forms |
| End-to-end smoke | Playwright (one flow) | Register → create → join → record → attest → lock → report → verify |

### 9.2 Must-Have Test Cases

| ID | Scenario | Expected |
|----|----------|----------|
| T-1 | Canonicalization is key-order independent | Same hash for reordered keys |
| T-2 | Modify one payload byte | `verifyChain` fails at that `seq` |
| T-3 | Delete a middle entry | Fails at the gap |
| T-4 | Swap two entries | Fails on `prevHash` linkage |
| T-5 | Replace a photo file on disk | Photo hash check fails |
| T-6 | Author attests own entry | 403 |
| T-7 | Non-member requests flat | 404 |
| T-8 | Record item while phase locked | 409 |
| T-9 | Lock with pending items | 422 with pending list |
| T-10 | Parallel appends (e.g. 10 concurrent) | All succeed with contiguous `seq`, no duplicates |
| T-11 | Repeated `Idempotency-Key` | Single entry created |
| T-12 | Upload wrong MIME / spoofed extension | 415 |
| T-13 | Oversized upload | 413 |
| T-14 | Mutating a ledger entry through the model | Rejected by hooks |
| T-15 | Move-out diff classification | Correct `DEGRADED / UNCHANGED / IMPROVED / NOT_ASSESSED` |
| T-16 | Expired/used invite | Rejected |
| T-17 | Public verify returns no personal data | Response contains no emails/names |
| T-18 | Receipt signature tampered | Rejected |

### 9.3 Quality Gates

- CI runs lint, unit, integration and component tests on every PR.
- Coverage thresholds: services + lib ≥ 80% lines; `hashchain.js` 100% branches.
- A test is added for every bug fixed.

---

## 10. AI Tool Usage Plan

Goal: show **effective, critical and honest** AI usage, since this is scored at 15%.

### 10.1 Where AI Is Used

| Phase | Use | Human responsibility |
|-------|-----|----------------------|
| Planning | Brainstorm ideas, critique feasibility, draft this PRD | Choose the idea and scope; edit decisions |
| Design | Review schema and hash-chain approach, challenge edge cases | Decide and record in ADRs |
| Scaffolding | Boilerplate (Vite config, Express app, Mongoose models) | Review, simplify, own structure |
| Implementation | Pair on services, reducers, components | Read every line; refactor to project conventions |
| Testing | Generate test case ideas and first drafts | Verify tests fail when code is wrong (mutation-style checks) |
| Review | Ask AI for security and code review | Decide which findings to act on |
| Docs | Draft README sections and API docs | Verify accuracy against running code |

### 10.2 `docs/AI_USAGE.md` Template

| # | Task | Tool/model | Prompt summary | Output used? | How I verified or changed it |
|---|------|-----------|----------------|--------------|------------------------------|
| 1 | Hash-chain design review | (fill in) | Asked for weaknesses of hash chain vs DB-admin rewrite | Partly | Added HMAC receipts; rejected blockchain suggestion (ADR-0001) |
| 2 | Concurrency handling | (fill in) | Asked how to avoid duplicate `seq` | Yes, modified | Wrote parallel-append test T-10 to prove it |
| … | … | … | … | … | … |

Also include a short section listing **AI suggestions that were wrong or rejected**, and why. This demonstrates judgement.

### 10.3 Practices

- Keep a project context file (`AGENTS.md` / `CLAUDE.md`) describing architecture rules, naming, and test commands so AI output matches conventions.
- Mark AI-assisted commits with a trailer such as `AI-Assisted: yes` where meaningful.
- Never merge AI output that you cannot explain; the viva will test this (§12).
- Prefer small, reviewable AI-assisted PRs over giant generated dumps.
- Do not paste secrets or real personal data into prompts.

---

## 11. GitHub & Documentation Plan

### 11.1 Repository Hygiene

- Public repo `deposit-proof`, with `main` protected by CI.
- Conventional commits: `feat(ledger): …`, `fix(upload): …`, `test(hashchain): …`, `docs: …`; reference FR IDs.
- Feature branches + PRs even when working solo; PR template with checklist (tests, docs, lint).
- Issues and a simple project board mapping to milestones.
- Tag `v1.0.0` at submission.

### 11.2 README Outline

1. What it is and the problem (3–4 lines) + screenshots as a supplement
2. Features
3. Architecture diagram (Mermaid) and tech stack
4. Quick start (prerequisites, `.env`, install, seed, run)
5. Demo script (3 minutes) including the tamper demo
6. API overview and link to `docs/API.md`
7. Testing instructions and CI badge
8. Design decisions (links to ADRs)
9. Security notes and legal disclaimer
10. Future work
11. AI usage summary (link to `docs/AI_USAGE.md`)

### 11.3 Architecture Diagram (for README)

```mermaid
flowchart LR
    subgraph Client["React (Vite) SPA"]
        UI[Pages & components]
        Q[TanStack Query]
    end
    subgraph Server["Node + Express"]
        R[Routes + middleware]
        C[Controllers]
        S[Services]
        L[lib: hashchain / itemState / diff]
        ST[Storage adapter]
    end
    DB[(MongoDB)]
    FS[(Photo storage)]

    UI --> Q --> R --> C --> S
    S --> L
    S --> DB
    S --> ST --> FS
```

### 11.4 ADR Topics

| ADR | Decision |
|-----|----------|
| 0001 | Hash-chained ledger instead of mutable records or blockchain |
| 0002 | Canonical JSON for deterministic hashing |
| 0003 | Transactions + optimistic concurrency + idempotency keys |
| 0004 | Corrections as superseding entries, never edits |
| 0005 | Derived item state instead of stored projections |
| 0006 | Local-disk storage adapter by default, cloud adapter optional |

### 11.5 Demo Script (3 minutes)

1. Log in as Tenant (seeded) and Landlord in two browser profiles.
2. Create the flat and accept the invite.
3. Tenant records an item with a photo; Landlord attests it.
4. Show the ledger and the hash chain; run **Verify** → valid.
5. Run `npm run demo:tamper`; run **Verify** → fails at the exact `seq`.
6. Show the pre-seeded locked move-out and the diff report; open the public verification link.

---

## 12. Independent Understanding (Viva Prep)

Be able to answer these without AI help.

| Question | Short answer |
|----------|--------------|
| Why a hash chain and not just a timestamped table? | Each entry commits to the previous one; changing history breaks every later hash, so tampering is detectable. |
| Why not use a blockchain? | No need for decentralized consensus here; adds cost and complexity. The threat is retroactive edits by one party or the operator, which a chain plus signed receipts handles. |
| What if someone with DB access rewrites the whole chain? | They would need to recompute every hash, and parties' receipts (and the HMAC) would no longer match. Anchoring externally is future work. |
| Why canonical JSON? | JSON key order and whitespace are not stable; hashing must be over a deterministic byte representation. |
| Why compute photo hashes on the server? | Client-supplied hashes can't be trusted; the server hashes exactly what it stored. |
| How do you handle two writers appending at once? | Transaction + unique `{flatId, seq}` index + conditional head update + bounded retries. |
| What is the idempotency key for? | Double taps and network retries shouldn't create duplicate entries. |
| How do you "edit" in an append-only model? | Append a new entry that supersedes the old; the reducer picks the latest non-superseded one. |
| Why store money in paise? | Floating-point errors; integers are exact. |
| Why derive item state instead of storing it? | One source of truth; no drift between ledger and projection; trade-off is read cost, acceptable at this scale. |
| How is role-based access enforced? | Per-flat membership middleware + service-level checks (e.g. attester ≠ author), returning 404 to non-members. |
| What does the verifier check beyond hashes? | Sequence continuity, chain head, photo file hashes, status consistency with the ledger. |
| What are the limits of this product legally? | It's an evidence aid; admissibility and binding effect need legal advice. |
| How would you scale it? | Shard by `flatId`, store photos in object storage + CDN, queue PDF generation, anchor head hashes periodically. |

---

## 13. Milestones

Adjust to the real deadline; the order matters more than the durations.

| Phase | Deliverable | Exit criteria |
|-------|-------------|---------------|
| P0 — Foundations | Repo, workspaces, lint, CI, `.env.example`, health endpoint | CI green on empty app |
| P1 — Core library | `hashchain.js`, `itemState.js`, `diff.js` + unit tests | T-1…T-4, T-15 pass |
| P2 — Auth & flats | Register/login, create flat, invite/accept | Integration tests pass; roles enforced |
| P3 — Ledger & uploads | Append service with transactions/idempotency, photo upload, attestation, lock | T-6…T-14 pass |
| P4 — Frontend core | Dashboard, create flat, inspection page, ledger explorer | Full move-in flow works in browser |
| P5 — Move-out & report | Move-out flow, diff, PDF, public verify, receipt | Full end-to-end demo works |
| P6 — Hardening | Security pass, accessibility pass, seed + tamper scripts, Playwright smoke | Checklist in §15 satisfied |
| P7 — Documentation | README, ADRs, API docs, AI_USAGE, screenshots, v1.0.0 tag | Reviewer can run it in 5 minutes |

---

## 14. Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Scope creep (payments, notifications) | Missed deadline | MoSCoW table; "Won't (v1)" list is binding |
| Transactions unavailable on local Mongo | Dev friction | Use Atlas free tier or run local replica set; tests use memory-server replica set |
| Hash mismatches from date/number formatting | False tamper alerts | Single `computeHash` function, ISO-ms dates, unit tests T-1/T-2 |
| Photo storage on ephemeral hosting | Lost evidence | Storage adapter; use Cloudinary/S3 for deployed demo |
| Over-claiming legal value | Credibility and liability | Explicit disclaimers; viva answer prepared |
| Large uploads on slow phones | Poor UX | Client-side resize before upload, limits and progress indicator |
| AI-generated code not understood | Lose viva marks | Review every line, write ADRs yourself, rehearse §12 |
| Complex UI delays delivery | Incomplete features | Build mobile-first minimal UI; polish last |

---

## 15. Definition of Done

**Product**
- [ ] Full move-in → move-out → report flow works for two real users
- [ ] Tamper demo reliably produces a failed verification at the right `seq`
- [ ] Public verification page works with a share token and exposes no personal data

**Code quality**
- [ ] Layering rules (§7.3) respected; core logic lives in pure `lib/` functions
- [ ] ESLint + Prettier pass; no dead code or TODO dumps
- [ ] Inputs validated with Zod on every route; errors follow the standard format

**Testing**
- [ ] All must-have tests (§9.2) pass in CI
- [ ] Coverage thresholds met
- [ ] One Playwright smoke test covers the happy path

**Security**
- [ ] Secrets only in env; tokens hashed at rest; rate limits active
- [ ] Upload validation (MIME, magic bytes, size) verified by tests

**Documentation & repo**
- [ ] README runnable from scratch in under 5 minutes
- [ ] `.env.example`, seed script and demo script included
- [ ] ADRs 0001–0004 written in own words
- [ ] `docs/AI_USAGE.md` complete, including rejected suggestions
- [ ] CI badge green; `v1.0.0` tagged

**Understanding**
- [ ] Can explain every item in §12 aloud without notes

---

## Appendix A — Glossary

| Term | Meaning |
|------|---------|
| Ledger | Append-only collection of entries describing everything that happened to a flat's record |
| Hash chain | Each entry stores the hash of the previous entry, linking them cryptographically |
| Attestation | The counterparty's confirmation or dispute of an entry |
| Supersede | A newer entry that replaces an earlier one's meaning without deleting it |
| Receipt | Signed summary (head seq/hash) a user can keep to later prove the chain state |
| Head | The latest ledger entry's `seq` and `hash` |

## Appendix B — Future Work

- External anchoring of head hashes (email receipts, public timestamping).
- Notifications (email/WhatsApp) for invites and pending attestations.
- Multi-flat dashboards for brokers and property managers.
- Deposit-deduction negotiation workflow with itemised claims.
- Offline-capable inspection (PWA) for poor connectivity.
- Perceptual-hash checks to flag reused or near-duplicate photos.
- Localization (Hindi, Marathi).

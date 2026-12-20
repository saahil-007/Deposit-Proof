# MoveInSaathi

**A tamper-evident, two-party move-in and move-out flat condition ledger.**

MoveInSaathi solves rental security-deposit disputes caused by informal, easily altered chat screenshots. Both the tenant and landlord jointly document a flat's fixtures at move-in and move-out, verify every entry through mutual attestation or dispute, and lock every change into a **SHA-256 hash-chained ledger** backed by **MongoDB**. At handover, the app produces a cascading condition-score breakdown, an indicative deposit refund/holdback summary, a signed A4 PDF report with an embedded QR code, and a zero-PII public verification link.

> **Evidence-Aid Notice:** MoveInSaathi documents property condition evidence signed by both parties. It is not a legal contract, escrow service, or substitute for legal advice.

---

## Features and Functionality

- **Role-Scoped Two-Party Onboarding**: Either party creates a flat ledger (property title, address, tenancy start date, security deposit in `₹`) and generates a one-time expiring invite link (`/join/:token`) for the counterparty.
- **72-Photo Real Flat Inspection Pool + Camera/File Uploads**: During move-in and move-out, inspect 6 core room fixture categories (`Wall Paint`, `Kitchen & Sink`, `Bathroom & Geyser`, `Wardrobe & Floor`, `Balcony & Grille`, `Fan & Main Door`) using 30 realistic move-in baseline photos, 7 distinct move-out after-states per fixture (42 post-tenancy photos), or custom JPEG/PNG/WebP uploads (up to 6 photos, 5 MB each, verified by magic bytes and SHA-256 hashed on upload).
- **Counterparty Attestation, Disputes & Append-Only Corrections**: Every recorded item stays `PENDING` until the counterparty marks it `ATTESTED` or `DISPUTED` with a reason. Corrections append a new superseding entry (`supersedesSeq`) without overwriting or deleting history.
- **Dual-Party Phase Locks**: Both members must approve locking `MOVE_IN` (with zero pending items) before `MOVE_OUT` opens, and both must approve locking `MOVE_OUT` before final report issuance.
- **Cascading Scores & Deposit Impact Analytics**: Every rating, photo selection, attestation, dispute, or move-out re-assessment updates live metrics—Move-In Condition (%), Move-Out Condition (%), Joint Consensus (%), Photo Coverage (%), Condition Shift, Indicative Refund vs. Under-Review Holdback (`₹`), and Per-Item Impact.
- **Tamper-Evident Ledger Explorer & Integrity Verifier**: Inspect raw sequential entries (`seq`, `prevHash`, `hash`), trigger live chain + binary photo re-verification, and pinpoint the exact sequence number (`firstBrokenSeq`) if any record is tampered with.
- **Signed PDF Report, Sample Archive & Zero-PII Public Verification**: Downloads a multi-section A4 PDF diff report (`pdfkit` + QR code) and HMAC-SHA256 signed receipt JSON, includes a dedicated [`/sample-reports`](https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app/sample-reports) showcase page for generated scenario reports, and provides a public `/verify/:shareToken` verifier for generated flat links that conceals personal names, emails, and contact details.

---

## Technologies Used

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, React Router v7, TanStack Query v5, Tailwind CSS v4, Lucide Icons |
| **Backend** | Node.js 22 (native TypeScript), Express 4, Zod, Multer, `file-type`, PDFKit, QRCode, Helmet, Cookie-Parser, `express-rate-limit` |
| **Database & Storage** | MongoDB (`mongodb` v7 official driver) with transactions & `stored_files` binary storage (plus `LocalDiskStorage` option) |
| **Security & Integrity** | `scrypt` password hashing, `HttpOnly` JWT cookies, Origin/CSRF verification, canonical JSON + SHA-256 hash chain, HMAC-SHA256 receipts |
| **Testing & CI** | Node built-in test runner (`tsx --test`), TypeScript (`tsc --noEmit`), GitHub Actions CI |

---

## Application Architecture

MoveInSaathi compiles into a **single-origin full-stack application** where Express serves both `/api/*` endpoints and the compiled Vite React bundle (`dist/`). This keeps authentication cookies strictly same-origin with zero CORS friction and requires only one URL in deployment.

```mermaid
flowchart LR
    subgraph Client["React 19 + Vite SPA (frontend/)"]
        Pages["Pages & Inspection Workspace"]
        Pool["72-Photo Evidence Pool & Camera Upload"]
        TQ["TanStack Query Cache & Optimistic UI"]
    end

    subgraph Shared["Isomorphic Pure Modules (shared/)"]
        HC["hashchain.ts (Canonical JSON + SHA-256)"]
        IS["itemState.ts & diff.ts (State + Cascading Scores)"]
        VAL["validators.ts (Zod Schemas)"]
    end

    subgraph Server["Node.js + Express API (backend/)"]
        MW["Middleware (Auth Cookie, Membership, Rate Limit, NoSQL Sanitize)"]
        CTL["Controllers & Routes"]
        SVC["Services (Ledger, Inspection, Report, Upload, Auth)"]
        ST["Storage Adapter (MongoBlobStorage / LocalDiskStorage)"]
    end

    DB[("MongoDB\nusers · flats · ledger_entries\nuploads · reports · stored_files")]

    Pages --> Pool --> TQ
    TQ -->|"/api/* JSON & Multipart"| MW --> CTL --> SVC
    SVC --> Shared
    SVC --> DB
    SVC --> ST --> DB
```

### Directory Structure

```text
.
├── frontend/                   # React 19 + Vite + Tailwind CSS v4 frontend
│   ├── index.html
│   └── src/
│       ├── api/                # Typed fetch wrapper & DTO types
│       ├── assets/images/      # Showcase and fixture reference JPEGs
│       ├── components/         # AnalyticsConclusionPanel, PhotoPicker, ItemCard, DiffTable, etc.
│       ├── context/            # AuthContext (cookie session)
│       └── pages/              # Landing, Auth, Dashboard, CreateFlat, JoinInvite, Inspection, Ledger, Report, SampleReports, PublicVerify
├── backend/                    # Express API + Node 22 native TypeScript server
│   ├── config/                 # Env loader & MongoDB collections/indexes
│   ├── controllers/            # HTTP request/response handlers
│   ├── middleware/             # JWT auth, flat membership, rate limits, NoSQL sanitization, error envelope
│   ├── routes/                 # /api/auth, /api/flats, /api/invites, /api/public
│   ├── scripts/                # seed.ts, tamper-demo.ts & generate-scenarios.ts
│   ├── services/               # Ledger chain transactions, inspection state, detailed PDF/diff reports, photo uploads
│   ├── storage/                # MongoBlobStorage & LocalDiskStorage
│   ├── tests/                  # Integration tests (auth, flats, concurrency, uploads, reports)
│   ├── app.ts                  # Express app factory & /api/health
│   └── server.ts               # Serves /api/* + Vite middleware (dev) or dist/ (prod)
├── shared/                     # Isomorphic TypeScript logic shared by frontend & backend
│   ├── diff.ts                 # Move-in vs. move-out diff & cascading score/holdback analytics
│   ├── evidencePool.ts         # 72-photo real flat pool catalog & fixture matcher
│   ├── evidencePoolMeta.ts     # Verified SHA-256 digests & byte counts for all 72 pool photos
│   ├── hashchain.ts            # Deterministic canonical JSON & SHA-256 chain verifier
│   ├── itemState.ts            # Event-sourced item state reducer
│   ├── sampleDemo.ts           # Landing preview ledger & diff dataset
│   ├── scenarioReports.ts      # 5 complete hash-chained scenario report datasets
│   ├── sha256.ts               # Pure SHA-256 helper
│   └── validators.ts           # Shared Zod schemas
├── public/evidence-pool/       # 72 optimized JPEG inspection assets (30 move-in + 42 move-out)
├── docs/
│   ├── reports/                # Generated scenario PDFs, signed receipts & summary matrix
│   └── screenshots/            # Application UI screenshots
├── Dockerfile                  # Non-root multi-stage Node 22 Alpine container
├── render.yaml                 # Render Free Web Service Blueprint
└── package.json
```

---

## Setup and Installation Instructions

### Prerequisites

- **Node.js `>= 22.18.0`** (uses native Node TypeScript stripping for production startup)
- **MongoDB** (a free [MongoDB Atlas `M0`](https://www.mongodb.com/atlas) cluster or local MongoDB replica set)

### Installation

1. **Clone the repository and install dependencies**

   ```bash
   git clone https://github.com/saahil-007/Deposit-Proof.git
   cd Deposit-Proof
   npm install
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Update `.env` with your MongoDB connection string and signing secrets:

   ```env
   NODE_ENV="development"
   PORT=3000
   APP_URL="http://localhost:3000"
   CLIENT_ORIGIN="http://localhost:3000"
   MONGODB_URI="mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority"
   MONGODB_DB_NAME="deposit_proof"
   JWT_SECRET="<run: openssl rand -hex 32>"
   RECEIPT_SECRET="<run: openssl rand -hex 32>"
   UPLOAD_STORAGE="auto"
   ```

---

## Instructions to Run the Application

### Development Mode

Starts the Express API and Vite React dev middleware together on `http://localhost:3000`:

```bash
npm run dev
```

### Seed Sample Data (Optional)

Creates a complete demo flat (`Flat 12B, Sea View Residency`) and two demo accounts in MongoDB:

```bash
npm run seed
```

- **Tenant:** `aarav@depositproof.demo` / `DemoPass123!`
- **Landlord:** `priya@depositproof.demo` / `DemoPass123!`

### Production Build & Start

```bash
npm run build
npm start
```

### Testing, Typechecking & Scenario Generation

```bash
npm run lint                # Typechecks frontend/, backend/, and shared/ via tsc --noEmit
npm test                    # Runs 15 unit and MongoDB integration tests
npm run generate:scenarios  # Regenerates all 5 scenario PDFs, signed receipts & summary in docs/reports/
npm run demo:tamper         # Mutates one entry directly in MongoDB (dev only) to test chain failure detection
```

To run the integration test suite directly against an external MongoDB URI:

```bash
TEST_MONGODB_URI="mongodb+srv://..." npm test
```

### Free Single-URL Hosting (Render / Koyeb / Docker)

- **Render (`render.yaml`)**: Create a new **Blueprint** from the GitHub repo, supply `MONGODB_URI`, and deploy (`RENDER_EXTERNAL_URL`, `JWT_SECRET`, and `RECEIPT_SECRET` are handled automatically).
- **Docker / Koyeb / Hugging Face Spaces**: Build with the included `Dockerfile` (`UPLOAD_STORAGE=mongo`, `PORT=3000`, `MONGODB_URI`, `JWT_SECRET`, `RECEIPT_SECRET`). Because `UPLOAD_STORAGE=mongo` stores photos and PDFs in MongoDB (`stored_files`), stateless free-tier restarts never lose evidence.

---

## Screenshots and Demonstration

### 1. Landing Page & Interactive Evidence Showcase
![MoveInSaathi Landing Page](docs/screenshots/01-landing.png)

### 2. Move-In Inspection with 72-Photo Evidence Pool & SHA-256 Hashing
![Move-In Inspection and 72-Photo Pool](docs/screenshots/02-inspection-pool.png)

### 3. Condition Diff, Cascading Deposit Breakdown & PDF Report Generation
![Condition Diff and PDF Report](docs/screenshots/03-diff-report.png)

### 4. Dedicated Sample & Scenario Reports Page (`/sample-reports`)
![Sample Reports Page](docs/screenshots/04-public-verify.png)

### Quick 3-Minute Walkthrough

1. Visit `/sample-reports` to inspect five pre-generated SHA-256 hash-chained scenario reports with downloadable A4 PDFs and signed receipts.
2. Register two accounts (Tenant and Landlord in separate browser windows) or run `npm run seed`.
3. Create a flat, open the generated `/join/:token` invite in the second browser, and accept to open `MOVE_IN_OPEN`.
4. Add room fixtures from the 72-photo pool, watch the counterparty attest or dispute entries, and approve the move-in lock on both accounts.
5. Start `MOVE_OUT_OPEN`, select post-tenancy after-states (e.g., degraded wall paint vs. restored kitchen counter), watch the score and refund/holdback breakdown update live, lock move-out, and download the signed PDF report or share its `/verify/:shareToken` link.

---

## AI Development Experience (Code0)

Code0 was used throughout the build as an iterative engineering pair—primarily to accelerate schema design, cryptographic boilerplate, and edge-case debugging while keeping architecture, validation rules, and trade-offs under manual review.

### Specific Tasks Assisted by Code0

1. **Canonical JSON & SHA-256 Hash-Chain Verifier (`shared/hashchain.ts`)**: Used Code0 to draft recursive key-sorting canonicalization and chain verification (`verifyChain`) returning the exact `firstBrokenSeq`. Reviewed every branch and added unit tests (`T-1` through `T-4`) verifying payload mutation, deletion, and entry swapping detection.
2. **Optimistic Concurrency & Idempotency in Ledger Appends (`backend/services/ledger.service.ts`)**: Collaborated with Code0 to wrap sequential appends in MongoDB transactions with conditional `chainHeadSeq` updates, bounded retries, and `Idempotency-Key` deduplication. Rejected an initial suggestion to store materialized item projections in a separate collection in favor of an event-sourced reducer (`shared/itemState.ts`) so projections can never drift from the ledger.
3. **72-Photo Evidence Pool & Cascading Analytics Engine (`shared/evidencePool.ts`, `shared/diff.ts`)**: Used Code0 to structure the 6-fixture pool (30 move-in + 42 move-out photos) and pure analytics function computing condition scores, consensus percentage, photo coverage, and indicative holdback/refund splits, then verified edge cases (unassessed items, disputes, zero-deposit flats) with deterministic `node:test` assertions.
4. **Debugging Deployment & Dual-Party Race Conditions**: Used Code0 to diagnose and fix a Render `npm install` `ERESOLVE` conflict involving `esbuild` peer dependencies, an atomic `invite.usedAt` race condition during invite acceptance, and a frontend optimistic-attestation timing issue where the phase-lock button could momentarily enable before the final `POST /entries` request settled.

---

## Sample & Scenario Reports

All generated sample reports are showcased exclusively on the dedicated [`/sample-reports`](https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app/sample-reports) page in the application. Each report is generated from a complete **SHA-256 hash-chained ledger** (`seq #1` through dual-party lock) backed by real verified JPEG evidence from [`public/evidence-pool/`](public/evidence-pool) and the shared scoring engine (`shared/diff.ts`). Every PDF includes a QR link, full `Head` / `Genesis` SHA-256 hashes, scoring methodology, embedded Before/After photo thumbnails with SHA-256 fingerprints, and the complete sequential ledger audit trail.

See the full breakdown in [`docs/reports/SCENARIO_REPORTS_SUMMARY.md`](docs/reports/SCENARIO_REPORTS_SUMMARY.md).

| Scenario | Property & Deposit | Outcome Tier & Score | Indicated Refund / Holdback | Chain Integrity | Sample Files & Live Route |
| --- | --- | --- | --- | --- | --- |
| **Flagship Sample (`demo-12b`)** | Flat 12B, Sea View Residency (₹1,50,000) | `DISPUTED_REVIEW_REQUIRED` (81.8%) | **₹1,41,750** / **₹8,250** (5.5%) | `VALID` (32 entries, 12 photos) | [PDF Report](docs/reports/01-sample-demo-12b-mixed-disputed.pdf) · [Signed Receipt](docs/reports/01-sample-demo-12b-mixed-disputed.receipt.json) · [View Sample](https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app/sample-reports?report=demo-12b) |
| **Scenario A · Full Refund** | Flat 402, Emerald Courtyard (₹1,20,000) | `FULL_REFUND_SUPPORTED` (98%) | **₹1,20,000** / **₹0** (0%) | `VALID` (32 entries, 12 photos) | [PDF Report](docs/reports/02-scenario-full-refund.pdf) · [Signed Receipt](docs/reports/02-scenario-full-refund.receipt.json) · [View Sample](https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app/sample-reports?report=scenario-full-refund) |
| **Scenario B · Minor Wear** | Flat 7C, Gulmohar Enclave (₹80,000) | `MINOR_WEAR_REVIEW` (84%) | **₹76,000** / **₹4,000** (5%) | `VALID` (32 entries, 12 photos) | [PDF Report](docs/reports/03-scenario-minor-wear.pdf) · [Signed Receipt](docs/reports/03-scenario-minor-wear.receipt.json) · [View Sample](https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app/sample-reports?report=scenario-minor-wear) |
| **Scenario C · Major Deduction & Revision** | Flat 18A, Skyline Crest (₹2,00,000) | `DEDUCTION_JUSTIFIED` (68%) | **₹1,26,000** / **₹74,000** (37%) | `VALID` (34 entries, 13 photos) | [PDF Report](docs/reports/04-scenario-deduction.pdf) · [Signed Receipt](docs/reports/04-scenario-deduction.receipt.json) · [View Sample](https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app/sample-reports?report=scenario-deduction) |
| **Scenario D · Tamper Alert** | Flat 504, Marina Heights (₹1,80,000) | `DEDUCTION_JUSTIFIED` (86% spoofed) | **₹1,60,200** / **₹19,800** (invalidated) | `BROKEN` at `#3` | [PDF Report](docs/reports/05-scenario-tampered-alert.pdf) · [Signed Receipt](docs/reports/05-scenario-tampered-alert.receipt.json) · [View Sample](https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app/sample-reports?report=scenario-tampered) |

- **Sample Reports API Endpoints**: `GET /api/public/sample-reports`, `GET /api/public/sample-reports/:token`, `GET /api/public/sample-reports/:token/pdf`, and `GET /api/public/sample-reports/:token/receipt`.
- **Public Verification API Endpoints (Real Flat Reports)**: `GET /api/public/verify/:shareToken`, `GET /api/public/verify/:shareToken/pdf`, and `GET /api/public/verify/:shareToken/receipt`.

---

## Error Handling, Testing & Known Limitations

- **Validation & API Error Format**: All inputs are validated via Zod (`shared/validators.ts`), file uploads inspect magic bytes via `file-type`, `$`-prefixed Mongo operators are stripped, and all errors return a uniform `{ error: { code, message, details? } }` payload (`400`–`429`).
- **Automated Test Coverage**: `npm test` runs `15` unit and integration tests covering hash-chain tampering, concurrent appends, idempotency keys, upload MIME/size enforcement, author-attestation blocking (`403`), non-member isolation (`404`), cascading analytics, 72-photo SHA-256 file integrity, and public verification across all 5 sample reports and live flat reports.
- **Known Limitations**:
  - Supports two parties (one tenant and one landlord) per flat in v1.
  - Holdback/refund figures are proportional indicators derived from condition scores rather than automated repair quotes or payment escrow.
  - Because database administrators with direct root access could rewrite an entire chain from `seq 1`, parties rely on downloaded HMAC-signed receipt JSON files (`GET /api/flats/:id/receipt`) for independent verification against off-platform copies.

---

## Demonstration & Links

- **GitHub Repository:** https://github.com/saahil-007/Deposit-Proof
- **Live Shared Preview:** https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app
- **Sample Reports Page:** https://ais-pre-ikfmylwhosylk6yf3qtmip-717082737485.asia-northeast1.run.app/sample-reports
- **Scenario Reports Matrix:** [`docs/reports/SCENARIO_REPORTS_SUMMARY.md`](docs/reports/SCENARIO_REPORTS_SUMMARY.md)
- **Health Check Route:** `/api/health`

---

## License

Apache-2.0 — see `package.json` for details.

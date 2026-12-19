# Deposit Proof

**A tamper-evident, two-party move-in and move-out flat condition ledger.**

Deposit Proof helps landlords and tenants document rental flat conditions jointly at move-in and move-out. Every room inspection, uploaded photo, counterparty attestation, dispute note, and phase lock is appended to a **SHA-256 hash-chained ledger** persisted in **MongoDB**, preventing silent backdating or unilateral edits.

> **Disclaimer:** Deposit Proof is an evidence aid for documenting rental flat condition. It is not a legal instrument, escrow service, or substitute for legal advice.

---

## Key Capabilities

- **Two-Party Joint Onboarding**: Create a flat ledger (title, address, tenancy start date, security deposit in ₹) and share a one-time expiring invite link with your landlord or tenant.
- **Immutable Inspection Phases**: Record room-by-room items (`1–5` condition rating, notes, and up to 6 JPEG/PNG/WebP photos). Each entry must be **Attested** or **Disputed** by the counterparty; revisions append superseding entries without erasing prior history.
- **Dual-Party Phase Locks**: Both parties must approve locking `MOVE_IN` before `MOVE_OUT` begins, and both must lock `MOVE_OUT` before final report generation.
- **Tamper-Evident SHA-256 Hash Chain & Photo Hashing**: Canonical JSON entries link sequentially (`seq`, `prevHash`, `hash`), and uploaded photos are hashed (`SHA-256`) at upload and re-verified on demand.
- **Persistent MongoDB Binary Storage**: Uploaded photos and generated PDF reports are stored in MongoDB (`stored_files`) by default so containers stay completely stateless across free-tier restarts and sleeps.
- **Signed Diff PDF & Zero-PII Public Verification**: Generates a downloadable A4 PDF diff report (`DEGRADED`, `UNCHANGED`, `IMPROVED`, `NOT_ASSESSED`) with an embedded QR code and HMAC-SHA256 verification receipt (`/verify/:token` hides names, emails, and contact details).

---

## Repository Structure

```text
.
├── frontend/                   # React 19 + Vite + Tailwind CSS v4 client
│   ├── index.html
│   ├── tsconfig.json
│   └── src/
│       ├── api/                # Typed fetch wrapper for /api/*
│       ├── assets/images/      # Bundled flat condition showcase & seed photos
│       ├── components/         # UI shell, ledger tamper preview, diff tables
│       ├── context/            # Auth session provider
│       ├── data/               # Landing page showcase & hero photo rows
│       └── pages/              # Landing, auth, dashboard, workspace, verify
├── backend/                    # Express API + Node 22 native TypeScript server
│   ├── config/                 # Env parsing & MongoDB connection + indexes
│   ├── controllers/            # HTTP controllers
│   ├── middleware/             # JWT cookie auth, membership, rate limits, validation
│   ├── routes/                 # /api/auth, /api/flats, /api/uploads, /api/reports
│   ├── scripts/                # seed.ts & tamper-demo.ts
│   ├── services/               # Ledger chain, inspection, diff PDF, auth, uploads
│   ├── storage/                # MongoBlobStorage (default) & LocalDiskStorage
│   ├── tests/                  # Integration tests (memory harness or TEST_MONGODB_URI)
│   ├── app.ts                  # Express app factory & /api/health
│   └── server.ts               # Serves /api/* + Vite (dev) or dist/ (production)
├── shared/                     # Pure isomorphic TypeScript shared by frontend & backend
│   ├── diff.ts                 # Move-in vs. move-out item comparison
│   ├── hashchain.ts            # Deterministic canonical JSON & SHA-256 chain verifier
│   ├── itemState.ts            # Phase item state reducer
│   ├── sampleDemo.ts           # Built-in public demo chain (/verify/demo-12b)
│   ├── sha256.ts               # Pure JS SHA-256 for browser + Node parity
│   └── validators.ts           # Shared Zod schemas
├── .github/workflows/ci.yml    # GitHub Actions CI (typecheck, tests, build)
├── Dockerfile                  # Non-root multi-stage Node 22 Alpine container
├── render.yaml                 # Render Free Web Service Blueprint
├── package.json
└── vite.config.ts
```

---

## Architecture Note: Single-Origin, Minimal Subdomains

Because `backend/server.ts` serves both the `/api/*` endpoints **and** the compiled React frontend (`dist/`) from one Express process, you **do not need separate `app.` and `api.` subdomains** or cross-origin proxies:

- **1 URL total** (works on a single platform subdomain or your root custom domain)
- **Zero CORS configuration issues**
- **Same-origin `HttpOnly` cookie sessions** work reliably across mobile and desktop browsers

---

## Prerequisites

- **Node.js `>= 22.18.0`** (uses native Node TypeScript type-stripping for `node backend/server.ts`)
- **MongoDB** (a free [MongoDB Atlas `M0`](https://www.mongodb.com/atlas) cluster works out of the box)

---

## Local Development

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and set at least:
   - `MONGODB_URI` — your MongoDB Atlas or local MongoDB connection string
   - `JWT_SECRET` — random 32+ character string (e.g., `openssl rand -hex 32`)
   - `RECEIPT_SECRET` — random 32+ character string (e.g., `openssl rand -hex 32`)

3. **Start the development server**

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000`.

4. **Optional: Seed demo accounts & flat ledger**

   ```bash
   npm run seed
   ```

   Demo credentials created in MongoDB:
   - **Tenant:** `aarav@depositproof.demo` / `DemoPass123!`
   - **Landlord:** `priya@depositproof.demo` / `DemoPass123!`

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Express API + Vite dev middleware on port `3000` |
| `npm run build` | Builds the React frontend into `dist/` |
| `npm start` | Runs the production server (`node backend/server.ts`) |
| `npm run lint` | Runs `tsc --noEmit` across `frontend/`, `backend/`, and `shared/` |
| `npm test` | Runs shared unit tests and backend integration tests (`9` test suites) |
| `npm run seed` | Seeds a sample flat (`Flat 12B, Sea View Residency`) into MongoDB |
| `npm run demo:tamper` | Mutates an entry in MongoDB (dev only) to demonstrate chain tamper detection |

To run integration tests against a real MongoDB instance instead of the built-in in-memory harness:

```bash
TEST_MONGODB_URI="mongodb+srv://..." npm test
```

---

## Free Non-Vercel Hosting (Single Origin, Minimal Subdomains)

All options below host the **entire full-stack app on one URL** and pair cleanly with a **free MongoDB Atlas `M0` (512 MB)** database.

### Step 0: Provision Free MongoDB Atlas (Required Once)

1. Create a free **`M0` cluster** at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with **Read and write to any database** permissions.
3. Under **Network Access**, allow access from your host's outbound IPs (or `0.0.0.0/0` for dynamic free PaaS containers).
4. Copy the driver connection string (`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`).

---

### Option 1: Render (Free Web Service via `render.yaml`) — *1 URL, Zero Config*

Render spins up the full app from `render.yaml` on a single `https://<your-app>.onrender.com` URL (or 1 custom domain with free TLS).

1. Push this repository to GitHub.
2. Open [Render Dashboard](https://dashboard.render.com/) → **New +** → **Blueprint** and select your repo.
3. When prompted, paste your `MONGODB_URI` (`JWT_SECRET` and `RECEIPT_SECRET` are auto-generated by `render.yaml`).
4. Deploy. Health checks hit `/api/health`, and `RENDER_EXTERNAL_URL` is auto-detected for invite and QR verification links.

> **Free-tier note:** Render free instances spin down after 15 minutes of inactivity (~30s wake-up). Uploaded photos and generated PDFs are stored in MongoDB (`UPLOAD_STORAGE=mongo`), so no data or evidence is lost on spin-down.

---

### Option 2: Koyeb (Free Eco Service via GitHub or `Dockerfile`) — *1 URL*

Koyeb provides a free Eco web service with no credit card required for basic deployments on a single `https://<app>-<org>.koyeb.app` URL.

1. Push this repo to GitHub.
2. In Koyeb → **Create Web Service** → choose **GitHub** (select **Docker** builder using the included `Dockerfile`).
3. Set environment variables:
   - `NODE_ENV=production`
   - `PORT=3000`
   - `MONGODB_URI=<your-atlas-uri>`
   - `UPLOAD_STORAGE=mongo`
   - `JWT_SECRET=<random-hex>`
   - `RECEIPT_SECRET=<random-hex>`
4. Deploy. Koyeb exposes `KOYEB_PUBLIC_DOMAIN`, which Deposit Proof detects automatically.

---

### Option 3: Hugging Face Spaces (Free Docker Space) — *1 URL*

Hugging Face Spaces offers generous free CPU/RAM Docker containers on a single URL.

1. Create a new **Space** with **Docker** SDK (`Blank` template).
2. Add your secrets in **Space Settings → Variables and secrets**: `MONGODB_URI`, `JWT_SECRET`, `RECEIPT_SECRET`, `UPLOAD_STORAGE=mongo`, `PORT=3000`.
3. In the Space's `README.md` YAML header, include `app_port: 3000` so Hugging Face routes traffic to port `3000`, then push the repository.

---

### Option 4: Self-Hosted Docker + Cloudflare Tunnel — *0 Subdomains (Root Apex Domain)*

If you want **zero subdomains** (`https://yourdomain.com` directly) on a free VPS (such as Oracle Cloud Always Free ARM) or home server:

```bash
docker build -t deposit-proof .
docker run -d \
  --name deposit-proof \
  -p 3000:3000 \
  --env-file .env \
  --restart unless-stopped \
  deposit-proof
```

Point a Cloudflare Tunnel (`cloudflared`) ingress rule directly from `https://yourdomain.com` to `http://127.0.0.1:3000` and set `APP_URL=https://yourdomain.com`.

---

## Comparison of Free Non-Vercel Hosts

| Host | URL / Subdomains | Build Mode | Persistent Photos/PDFs | Free Tier Notes |
| --- | --- | --- | --- | --- |
| **Render** | 1 URL (`*.onrender.com`) | Native Node (`render.yaml`) | Stored in MongoDB | Sleeps after 15 min idle |
| **Koyeb** | 1 URL (`*.koyeb.app`) | `Dockerfile` or Node | Stored in MongoDB | Fast cold start; 1 free Eco service |
| **HF Spaces** | 1 URL (`huggingface.co/spaces/...`) | `Dockerfile` (`app_port: 3000`) | Stored in MongoDB | Generous CPU/RAM; sleeps after 48h idle |
| **VPS + Cloudflare Tunnel** | **0 subdomains** (root domain) | `Dockerfile` | MongoDB or Disk | Always on, zero cold start |

---

## Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `MONGODB_URI` | Yes (for accounts/ledgers) | — | MongoDB connection string |
| `MONGODB_DB_NAME` | No | `deposit_proof` | Target MongoDB database name |
| `JWT_SECRET` | Recommended in prod | Random per boot | Signs `HttpOnly` auth session cookies |
| `RECEIPT_SECRET` | Recommended in prod | Random per boot | HMAC-SHA256 key for report verification receipts |
| `UPLOAD_STORAGE` | No | `auto` | `auto` (MongoDB when connected), `mongo`, or `disk` |
| `UPLOAD_DIR` | No | `./data/uploads` | Local disk directory when `UPLOAD_STORAGE=disk` |
| `APP_URL` | No | Auto-detected | Base URL used in invite links and PDF QR codes |
| `CLIENT_ORIGIN` | No | Same as `APP_URL` | Allowed origin for cookie CSRF checks |
| `PORT` | No | `3000` | HTTP server bind port |

---

## Security & Integrity Safeguards

- **Server-Only Secrets**: Database credentials and HMAC/JWT keys live strictly in server environment variables and never enter the Vite bundle.
- **NoSQL Injection Defense**: Request middleware strips `$`-prefixed operator keys and prototype keys from incoming bodies, queries, and params.
- **Cookie & CSRF Protection**: Auth tokens are stored in `HttpOnly` cookies with origin checks on state-changing requests and rate limiting on auth/upload routes.
- **Upload Magic-Byte Verification**: Uploaded files are inspected via `file-type` magic bytes (allowing only JPEG, PNG, and WebP up to 5 MB) and hashed with SHA-256.
- **Public Verification Privacy**: `/verify/:token` omits tenant/landlord names, emails, and addresses while still allowing anyone to verify the hash chain and HMAC receipt.

# MoveInSaathi Scenario & Sample Reports

Every report below is generated deterministically from a complete **SHA-256 hash-chained ledger** (`seq #1` through phase-lock) using verified JPEG evidence from [`public/evidence-pool/`](../../public/evidence-pool) and the shared scoring engine (`shared/diff.ts`).

| Scenario | Property & Deposit | Outcome Tier & Score | Refund / Holdback | Chain Integrity | Artifacts & Live Route |
| --- | --- | --- | --- | --- | --- |
| **Flagship Demo (demo-12b)** | `Flat 12B, Sea View Residency` (₹1,50,000) | `DISPUTED_REVIEW_REQUIRED` (81.8%) | **₹1,41,750** / **₹8,250** (5.5%) | VALID (32 entries, 12 photos) | [PDF](01-sample-demo-12b-mixed-disputed.pdf) · [Receipt](01-sample-demo-12b-mixed-disputed.receipt.json) · `/sample-reports?report=demo-12b` |
| **100% Refund Supported** | `Flat 402, Emerald Courtyard` (₹1,20,000) | `FULL_REFUND_SUPPORTED` (98%) | **₹1,20,000** / **₹0** (0%) | VALID (32 entries, 12 photos) | [PDF](02-scenario-full-refund.pdf) · [Receipt](02-scenario-full-refund.receipt.json) · `/sample-reports?report=scenario-full-refund` |
| **Minor Wear Review** | `Flat 7C, Gulmohar Enclave` (₹80,000) | `MINOR_WEAR_REVIEW` (84%) | **₹76,000** / **₹4,000** (5%) | VALID (32 entries, 12 photos) | [PDF](03-scenario-minor-wear.pdf) · [Receipt](03-scenario-minor-wear.receipt.json) · `/sample-reports?report=scenario-minor-wear` |
| **Deduction Justified** | `Flat 18A, Skyline Crest` (₹2,00,000) | `DEDUCTION_JUSTIFIED` (68%) | **₹1,26,000** / **₹74,000** (37%) | VALID (34 entries, 13 photos) | [PDF](04-scenario-deduction.pdf) · [Receipt](04-scenario-deduction.receipt.json) · `/sample-reports?report=scenario-deduction` |
| **Tamper Detected (#3)** | `Flat 504, Marina Heights` (₹1,80,000) | `DEDUCTION_JUSTIFIED` (86%) | **₹1,60,200** / **₹19,800** (11%) | BROKEN at #3 | [PDF](05-scenario-tampered-alert.pdf) · [Receipt](05-scenario-tampered-alert.receipt.json) · `/sample-reports?report=scenario-tampered` |

## How Each Scenario Was Constructed

1. **Flagship Demo (`demo-12b`)** — 32 hash-chained entries across all 6 room fixture families. Kitchen and Entry fixtures improve (`+1` each), Balcony shows minor monsoon wear (`-1`), and Living Room Wall Paint drops (`4 -> 2`) with a counterparty **`DISPUTED`** flag, triggering `DISPUTED_REVIEW_REQUIRED`.
2. **Scenario A · Full Refund (`scenario-full-refund`)** — All 6 fixtures match or exceed move-in condition (`+3` net shift, `100%` consensus, `100%` photo coverage), resulting in **₹0 holdback** and `FULL_REFUND_SUPPORTED`.
3. **Scenario B · Minor Wear Review (`scenario-minor-wear`)** — 4 unchanged fixtures plus mild fair wear on Wall Paint and Bathroom tiles, mutually `ATTESTED` with zero disputes, landing in `MINOR_WEAR_REVIEW` (`<= 10%` holdback).
4. **Scenario C · Major Deduction & Superseding Revision (`scenario-deduction`)** — Demonstrates append-only `supersedesSeq` revision on Living Room Wall Paint (initial `3/5` disputed by landlord, revised to `2/5` and attested), combined with severe bathroom seepage (`5 -> 1`) and corroded balcony grille weld (`5 -> 1`), yielding `DEDUCTION_JUSTIFIED`.
5. **Scenario D · Tamper Detection Alert (`scenario-tampered`)** — Simulates unauthorized post-lock database tampering on entry `#3` (altering Move-In Living Room Wall Paint from `2/5` pre-existing wear to `5/5` spotless without valid downstream hashes). `verifyChain` immediately pinpoints `firstBrokenSeq: 3` and marks the cryptographic receipt invalid.

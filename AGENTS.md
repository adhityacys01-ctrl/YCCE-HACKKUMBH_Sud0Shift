# AGENTS.md — Btwin Engineering & Scientific Guide

Authoritative engineering guide for all AI coding agents contributing to **Btwin** (HackKumbh 2026 Track **MED-01**, Team **Sud0Shift**). Follow every rule in this document strictly.

---

## 1. Project Identity & Mission

- **Product Name:** Btwin
- **Track:** MED-01 — *The Virtual Cell: Flight Simulator for Living Cells* (HackKumbh 2026)
- **Team:** Sud0Shift
- **Tagline:** *Predict. Experiment. Learn.*
- **Mission:** Build an evidence-backed virtual cell flight simulator that predicts transcriptional responses (`delta-y`) to unseen CRISPRi gene perturbations, quantifies calibrated per-gene epistemic uncertainty, and runs a closed-loop 10-round active-learning oracle experiment (`20` genes/round, `200` total budget) to maximize scientific discovery under a strict experimental budget.
- **Target Users:** Computational biologists, translational R&D scientists, target-discovery teams, and HackKumbh 2026 MED-01 judges.
- **Explicit Non-Goals:** Btwin is **not** a healthcare chatbot, clinical advisor, patient-facing app, or generic SaaS analytics dashboard.

---

## 2. MED-01 Scientific Objectives, Datasets & Hard Constraints

### 2.1 Two-Stage Scientific Architecture
1. **Stage 1 — Perturbation Predictor:**
   - Predict pseudobulk gene expression shift (`delta-y`) for unseen CRISPRi target genes from unperturbed control distributions plus approved frozen biological priors (GO, STRING, Harmonizome, NCBI Gene text embeddings, or precomputed ESM2 embeddings).
   - **24h MVP Scope:** Pseudobulk over the **top 2,000 highly variable genes (HVGs)** is explicitly approved.
   - **Out of Scope:** Pretraining foundation models (`scGPT`, `Evo`, `State`) from scratch on raw FASTQ files.
2. **Stage 2 — Virtual Wet-Lab Oracle Loop:**
   - Strict **10-round active-learning loop**, selecting **20 genes per round** (**200 total gene budget**) against a hidden ground-truth `.h5ad` split.
   - After each revealed batch of 20 perturbations, update the predictor and uncertainty estimator before selecting the next round.
3. **Uncertainty Estimator:**
   - Must produce **calibrated per-gene epistemic uncertainty** (e.g., deep ensembles, MC dropout, Gaussian Processes, or evidential heads) that directly drives Stage 2 acquisition.

### 2.2 Approved Datasets & Split Hygiene
- **Primary Datasets (Replogle et al., 2022):**
  - `K562_essential_normalized_bulk_01.h5ad` (`76.07 MB`)
  - `rpe1_normalized_bulk_01.h5ad` (`90.93 MB`)
- **Cross-Cell-Line Benchmark:** Arc Virtual Cell Challenge benchmark.
- **Split Hygiene:** Strictly isolate `train`, `dev/tune`, and `blind/oracle` perturbation gene sets. Never expose blind split labels or oracle targets to preprocessing, feature selection, hyperparameter tuning, or model selection.

### 2.3 Mandatory Baselines & Evaluation Metrics
All evaluations use `ArcInstitute/cell-eval2` (CPU-ready) and must log fixed seeds across runs:
- **Mandatory Baselines:**
  1. `Control` (zero expression shift: `delta-y = 0`)
  2. `Perturbation-Mean` (mean perturbation shift across observed training perturbations)
  3. `Ridge-Linear` (L2-regularized linear baseline on approved priors)
  4. `Uniform Random Acquisition` (`20` genes/round for 10 rounds, averaged across **5 seeds**)
- **Required Metrics:**
  - `PDS` (Perturbation Discrimination Score — **must strictly beat `Perturbation-Mean`**)
  - `DES` (Differential Expression Score)
  - `delta_pearson_degs` (Pearson correlation on differentially expressed genes at `FDR <= 0.05`)
  - `MAE` (Mean Absolute Error)
  - `ALC-AUC` (Active Learning Curve Area Under Curve across Rounds 1–10 — **must strictly beat `Uniform Random Acquisition`**)
  - **Calibration Spearman `rho`:** Spearman rank correlation between predicted epistemic uncertainty and actual out-of-distribution prediction error.

### 2.4 Hard Disqualifiers (Zero Tolerance)
Any of the following invalidates the submission:
1. Failing a **live oracle swap** on stage (switching the hidden oracle to a freshly seeded blind split or swapping `K562 <-> RPE1`).
2. Collapsing to the dataset mean (failing `PDS > Perturbation-Mean`).
3. Failing `ALC-AUC > Uniform Random Acquisition`.
4. Any data leakage between `train`/`dev` and `blind` splits.
5. Precomputed lookup tables or caches keyed to judge inputs.
6. Non-reproducible random seeds or unlogged stochasticity.
7. Using an LLM anywhere in the core perturbation predictor or active-learning acquisition solver.

### 2.5 Submission & `EVAL_REPORT.md` Requirements
- Maintain a concise one-page [EVAL_REPORT.md](./EVAL_REPORT.md) at the repository root covering its 6 required sections:
  1. Track & team (including public repo URL and **freeze commit SHA** tagged at submission)
  2. Dataset & split hygiene (exact filenames, sizes, split definitions, fixed seeds, leakage confirmation)
  3. Quantitative table vs. all mandatory baselines
  4. Ablation / failure analysis
  5. Hardware & runtime notes (peak memory, cold-start, per-input latency, and **offline Airplane-Mode proof**)
  6. **Single reproducibility command** for judges to run end-to-end evaluation.
- All model weights, biological priors, and datasets required for the demo must be cached locally for **100% offline execution**.

---

## 3. Technology Stack & Hardware Environment

### 3.1 Frontend Stack
- **Runtime / Package Manager:** Bun (`1.4.4` verified on host)
- **Framework:** Next.js App Router (`16.5.3` initialized in `frontend/`), React (`19.3.1`), TypeScript (`strict: true`)
- **Styling & Icons:** Tailwind CSS (`4.3.3`), shadcn/ui conventions, Lucide React
- **Visualizations:** Plotly.js (`plotly.js-dist-min` `4.3.1`, dynamically imported client-side)
- **State & Validation:** TanStack Query (server state), Zustand (client/lab UI state), Zod (runtime API boundary validation)

### 3.2 Backend Stack (Provisional — Not Yet Implemented)
- **Python Environment:** **Python 3.11 or 3.12** via `uv venv --python 3.12` (Note: host system `python3` is `3.14.10`; do **not** use 3.14 for PyTorch, Scanpy, or `ArcInstitute/cell-eval2`).
- **API & Compute:** FastAPI, Uvicorn, PyTorch (CUDA), Scikit-learn, Scanpy, AnnData, NumPy, SciPy, `ArcInstitute/cell-eval2`.

### 3.3 Local Hardware Constraints
- **GPU Target:** **NVIDIA GeForce RTX 3050 Laptop GPU (6 GB VRAM)**.
- Design all models, batch sizes, mixed precision (`FP16`/`BF16` where numerically safe), top-2,000 HVG pseudobulk tensors, and ensemble counts to stay comfortably under **6 GB VRAM** (target `< 4 GB` peak VRAM with safety headroom) and execute the full **10-round live stage demo in under 60 seconds**.

---

## 4. Product Scope (7 Approved Screens) & Exclusions

### 4.1 Approved Routes
The application has **7 primary routes** and **7 sidebar navigation items**:
1. **`/` — Dashboard:** Overview KPIs (`PDS`, `ALC-AUC`, `DES`, `delta_pearson_degs`, Spearman `rho`), active-learning status snapshot, dataset readiness, and direct links to Simulator and Lab.
2. **`/datasets` — Datasets:** Approved `.h5ad` catalog (`K562`, `RPE1`, `HepG2`), split hygiene inspector (`train`/`dev`/`blind` gene counts, top-2000 HVG summary, unperturbed control stats), and local `.h5ad` upload/registration for live oracle swaps.
3. **`/simulator` — Perturbation Simulator:** Query unseen CRISPRi target genes, inspect predicted pseudobulk `delta-y` vector, top perturbed DEGs, biological prior context (GO/STRING/embedding neighbors), and per-gene calibrated epistemic uncertainty.
4. **`/lab` — Active Learning Lab:** Closed-loop 10-round × 20-gene (`200` budget) controller governed by the explicit state machine:
   - Active states: `Idle -> Initializing -> Selecting -> Revealing -> Training -> Evaluating -> Completed`
   - Terminal exception states: `Failed`, `Cancelled` (with deterministic reset back to `Idle`)
   - Embedded diagnostics: batch acquisition reasoning (why the 20 genes were selected), uncertainty calibration scatter/rank plot, `ALC-AUC` learning curve vs. `Uniform Random Acquisition`, and round-by-round history table.
5. **`/evaluation` — Evaluation & Report:** Quantitative comparison table against `Control`, `Perturbation-Mean`, `Ridge-Linear`, and `Uniform Random Acquisition`; Spearman `rho` summary; ablation & hardware/offline-readiness notes; and `EVAL_REPORT.md` preview/export.
6. **`/tissue-context` — Tissue Context Intelligence:** Reference tissue RNA filtering & comparison using Human Protein Atlas (`rna_tissue_consensus.tsv.zip`) matched strictly by normalized Ensembl gene IDs without altering or retraining Stage 1/Stage 2 models (`GET /api/tissue-context/{status,tissues,metadata}`, `POST /api/tissue-context/{analyze,compare}`).
7. **`/neuron-explorer` — Neuron Experiment Explorer:** Published human iPSC-derived neuron PSAP knockout differential expression explorer from Tian et al. (2021, GEO `GSE152988`), displaying verified KO-vs-WT volcano plots, measured expression shifts, missing-padj handling, CSV export, and clearly separated GO/HPA context (`GET /api/neurons/{status,experiments,metadata,genes/{gene_id},export}`, `POST /api/neurons/analyze`).

### 4.2 Explicitly Excluded Features
Do **not** build any of the following:
- Authentication, login screens, user profiles, RBAC, or billing/pricing pages.
- Marketing landing pages, decorative hero banners, or generic SaaS templates.
- Chatbots, conversational AI panes, or clinical/medical recommendations.
- Notification centers or notification bell icons.
- 3D cellular animations or decorative WebGL graphics.
- Separate routes or sidebar items for *Model Hub*, *Uncertainty Explorer*, *Gene Network*, or *Experiment History* — integrate those diagnostics inside the 5 approved screens.

---

## 5. Explicit Resolution of Contradictions

1. **5-Screen Text Spec vs. Visual Reference Mockup:**
   - The **5-screen text specification strictly governs** route count, sidebar navigation (5 items only), and excluded features. Never add extra pages or notification bells shown in generic mockups.
   - Adopt the mockup's **clean light scientific aesthetic** (`#F7F8FA` canvas, `#FFFFFF` cards, `#E5E7EB` borders, `#635BFF` violet accent, tabular numbers, dense scannability) while housing uncertainty calibration, batch acquisition reasoning, pathway/gene metadata, and round history inside `/simulator`, `/lab`, and `/evaluation`.
2. **Phase Execution Scope:**
   - **Phase 1:** Establish this `AGENTS.md` and initialize the `frontend/` Next.js + TypeScript + Tailwind foundation.
   - **Phases 2–8:** Build the 5 frontend screens, implement the Python 3.12 `backend/` ML & active-learning oracle service, integrate live API contracts, benchmark against `cell-eval2` baselines, verify offline/live-swap readiness, and freeze `EVAL_REPORT.md`.
3. **Current Repository State vs. Proposed API Contracts:**
   - This repository initially contained only `README.md` and `EVAL_REPORT.md` (with `frontend/` scaffolded in Phase 1 and `backend/` not yet created).
   - All backend endpoints listed below are **proposed / unconfirmed** until `backend/` is implemented and verified:
     - `GET /health`
     - `GET /datasets`, `POST /datasets/upload`, `GET /datasets/{id}`
     - `GET /genes`
     - `POST /predict`
     - `POST /experiments/start`, `POST /experiments/next`, `GET /experiments/status`, `GET /experiments/history`
     - `GET /metrics`, `GET /uncertainty`, `GET /evaluation/export`
   - **Strict Truthfulness Rule:** Never invent backend responses, fabricate benchmark numbers, or silently fall back to mock data when an API call fails. Keep any frontend demonstration fixtures strictly isolated in `frontend/src/mocks/`, opt-in only, and visibly badged in the UI as **Demonstration Data (Not Live Backend Output)**.

---

## 6. UI/UX Design Tokens & Typography

| Token | Value | Usage |
|---|---|---|
| Canvas background | `#F7F8FA` | App shell background |
| Card / panel surface | `#FFFFFF` | Elevated cards, tables, chart containers |
| Subtle surface / hover | `#F1F3F7` | Table striping, hover states, input fills |
| Border / divider | `#E5E7EB` | 1px hairlines on cards, sidebar, tables |
| Primary text | `#111827` | Headings, metric values, active labels |
| Secondary / muted text | `#64748B` | Descriptions, table headers, axis ticks |
| Primary accent | `#635BFF` (hover `#5148E5`) | Primary CTAs, active nav, model series, focus rings |
| Semantic success | `#16A34A` | Baseline beaten, completed round, calibrated pass |
| Semantic warning | `#D97706` | High epistemic uncertainty, offline/demo banner |
| Semantic danger | `#DC2626` | Failed run, disqualifier alert, error banner |
| Semantic info | `#2563EB` | Diverging low-shift / neutral secondary chart series |

- **Typography:** Clean geometric sans-serif (`Inter` or `Geist`) for UI copy; monospace (`JetBrains Mono` or `Geist Mono`) for gene symbols/IDs, commit SHAs, file paths, and numeric readouts.
- **Numeric Alignment:** Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) across all KPI cards, tables, round counters, and chart axes.

---

## 7. Plotly Visualization Rules

- Always load Plotly via `next/dynamic(..., { ssr: false })` to avoid Next.js SSR `window` errors.
- Enforce light scientific styling: `paper_bgcolor: "transparent"`, `plot_bgcolor: "#FFFFFF"`, `#E5E7EB` gridlines, `#111827` titles, `#6B7280` tick labels, and explicit axis titles with units.
- Use consistent color semantics: `#635BFF` for **Btwin** model series, `#6B7280` / `#9CA3AF` dashed lines for baselines (`Perturbation-Mean`, `Ridge-Linear`, `Uniform Random`), `#10B981` / `#EF4444` for positive/negative `delta-y` or calibration thresholds.
- Every plot must support responsive resizing (`useResizeHandler` + `autosize: true`), informative hover tooltips (gene symbol, `delta-y`, uncertainty `sigma`, round index), and zero 3D chart types.

---

## 8. State, Error Handling, Performance & Accessibility

- **State Boundaries:**
  - **TanStack Query** owns all backend data fetching, polling during active-learning runs, caching, and error states.
  - **Zustand** owns local UI state (selected dataset/cell line, simulator gene selection, active-learning configuration, and explicit Lab state-machine transitions).
  - **Zod** validates every API request/response payload at the client boundary; surface schema mismatches explicitly as errors rather than coercing silently.
- **Error & Loading UX:** Provide explicit loading skeletons, empty states with actionable guidance, and clear error banners with retry controls when the backend is unreachable or returns non-2xx responses. Never mask failed API calls with `src/mocks/`.
- **Performance:** Keep the 2,000-HVG tables paginated or virtualized, memoize Plotly trace transforms, and code-split chart modules per route. On the backend, pre-cache HVG indices and frozen priors on disk so Stage 1 inference and Stage 2 10-round updates complete sub-minute on an RTX 3050 (6 GB VRAM).
- **Accessibility:** Use semantic landmarks (`<aside>`, `<header>`, `<main>`), full keyboard navigation for sidebar links/tabs/tables, `aria-live="polite"` updates for `/lab` state-machine round transitions, WCAG AA text contrast on `#FFFFFF`/`#F7F8FA`, and visible `#635BFF` focus rings.

---

## 9. Engineering Standards

- **Frontend:** TypeScript `strict: true` (forbid `any` and unsafe casts); clean ESLint (`bun run lint`) and production build (`bun run build`); keep components modular and domain-focused (`src/components/`, `src/lib/schemas/`, `src/hooks/`, `src/stores/`).
- **Backend (when implemented):** Python 3.11/3.12 (`uv`), strict type hints, Pydantic v2 schemas matching frontend Zod contracts, Ruff formatting/linting, Pytest unit & integration tests (including split-leakage tests and live oracle-swap tests), and deterministic seed management (`torch`, `numpy`, `random`) logged on every experiment.
- **Security & Provenance:** Never execute untrusted pickle/code payloads; validate `.h5ad` uploads safely; record dataset hash, split seed, and git commit SHA in every evaluation export.

---

## 10. 12-Step Development Workflow

1. **Bootstrap & Rules:** Lock `AGENTS.md` and `frontend/` TypeScript/Tailwind/Bun foundation.
2. **Design System & Shell:** Implement design tokens, typography, and the 5-route sidebar layout (`/`, `/datasets`, `/simulator`, `/lab`, `/evaluation`).
3. **Contracts & Isolated Mocks:** Define Zod schemas for all proposed endpoints and isolated `src/mocks/` fixtures (explicitly badged when active).
4. **Core Read Screens:** Build `/` (Dashboard) and `/datasets` (Dataset & split-hygiene inspector).
5. **Simulator Screen:** Build `/simulator` with `delta-y` distribution, top DEGs, prior context, and epistemic uncertainty view.
6. **Active Learning Lab UI:** Build `/lab` enforcing the `Idle -> Initializing -> Selecting -> Revealing -> Training -> Evaluating -> Completed` (`Failed`/`Cancelled`) state machine, batch reasoning, and `ALC-AUC` / calibration charts.
7. **Evaluation Screen:** Build `/evaluation` with baseline comparison table and `EVAL_REPORT.md` export preview.
8. **Backend Environment & Priors:** Set up `backend/` with `uv venv --python 3.12`, FastAPI, PyTorch CUDA (RTX 3050), AnnData/Scanpy, `cell-eval2`, and cached frozen biological priors.
9. **Stage 1 Predictor & Uncertainty:** Implement the top-2000 HVG `delta-y` model + calibrated epistemic uncertainty estimator + mandatory baselines (`Control`, `Perturbation-Mean`, `Ridge-Linear`).
10. **Stage 2 Oracle & Loop:** Implement the strict 10-round × 20-gene active-learning oracle loop + 5-seed `Uniform Random Acquisition` baseline with zero blind-split leakage.
11. **Live Integration & Swap Test:** Wire `frontend/` to `backend/` over HTTP, remove/disable mock fallback by default, and verify live oracle swap (`K562 <-> RPE1` and freshly seeded blind splits) in `< 60s` and `< 6 GB VRAM`.
12. **Freeze & Verify:** Populate root `EVAL_REPORT.md` with verified `cell-eval2` results, single reproducibility command, Airplane-Mode offline proof, and freeze commit SHA.

---

## 11. Definition of Done

A release or stage submission is **Done** only when all checks pass:
- [ ] **Screen Fidelity:** Only approved routes (`/`, `/datasets`, `/simulator`, `/lab`, `/evaluation`, `/tissue-context`, `/neuron-explorer`) exist; all excluded features remain absent.
- [ ] **Scientific Validity:** `PDS > Perturbation-Mean`, `ALC-AUC > Uniform Random Acquisition` (5-seed average), and positive calibrated Spearman `rho` verified via `ArcInstitute/cell-eval2`.
- [ ] **No Disqualifiers:** Live oracle swap (`K562 <-> RPE1` and fresh blind seed) passes without code changes, lookup tables, split leakage, or LLMs in the solver.
- [ ] **Hardware & Speed:** Full 10-round × 20-gene demo runs in **< 60 seconds** within **6 GB VRAM** on RTX 3050 Laptop GPU.
- [ ] **Offline Readiness:** Works cleanly with network disabled (cached datasets, frozen priors, and local weights).
- [ ] **Code Quality:** `cd frontend && bun run lint && bun run build` passes with zero errors; backend `pytest` and `ruff` pass cleanly.
- [ ] **Report Freeze:** Root `EVAL_REPORT.md` is complete, accurate, one-page concise, and tagged with the exact freeze commit SHA.

# EVAL_REPORT.md — Btwin (Sud0Shift)

## 1. Track & team
- **Track code and title:** MED-01 — *The Virtual Cell: Flight Simulator for Living Cells*
- **Team name:** Sud0Shift (Product: **Btwin**)
- **Public repo URL + freeze commit:** `https://github.com/adhityacys01-ctrl/YCCE-HACKUMBH_Sud0Shift` (base commit `09eed02`; tag at final submission freeze)
- **Live app run commands:**
  - Backend (CUDA): `PYTHONPATH=. backend/.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8001`
  - Frontend: `cd frontend && bun run build && bun run start -- --port 3001`

## 2. Dataset & split hygiene
- **Datasets and exact versions:**
  - **K562** (Replogle et al., *Cell* 2022): `K562_essential_normalized_bulk_01.h5ad` (`79,766,954` bytes / `76.07 MB`, SHA256 `c1ca6456c9c9f1aa2b02c496eb64d1dc3e6a852edbd744d682b8d2c95fd36829`)
  - **RPE1** (Replogle et al., *Cell* 2022): `rpe1_normalized_bulk_01.h5ad` (`95,350,546` bytes / `90.93 MB`, SHA256 `a3c5bfd0f15d63938bc80c9b8874b9cd761e3a23caf5ffe7966bae4e887ec89d`)
  - **HepG2** (Nadig & O'Conner et al., 2024): `hepg2_normalized_bulk.h5ad` (`19,358,269` bytes / `18.46 MB`, gzip pseudobulk compressed from `NadigOConner2024_hepg2.h5ad`, `145,473` cells × `9,624` genes, SHA256 `2b44248cd9e5590689e7c187998f12f181bee3dc6fea51b82402369f2762e584`)
- **Train / dev / blind split definition & leakage prevention (`seed=42`):**
  - **K562:** `1,646` train/dev + `411` blind holdout + `109` non-targeting controls (`zero_overlap_verified = true`)
  - **RPE1:** `1,914` train/dev + `479` blind holdout + `130` non-targeting controls (`zero_overlap_verified = true`)
  - **HepG2:** `1,914` train/dev + `479` blind holdout + `130` non-targeting controls (`zero_overlap_verified = true`)
  - Top-`2,000` HVGs, 5-fold OOF Ridge linear bases, HepG2 control Z-normalization (`1e4` + `log1p`), and RPE1 non-finite (`+inf` in `ATF3`/`CCL2`) column median imputation computed **strictly on controls / 80% `train_dev` split**.
  - Frozen biological priors (`dim=1216`): STRING v12 full functional network (`9606.protein.links.v12.0`, 256-dim SVD) + physical PPI (128-dim) + 1-hop & 2-hop graph diffusion (256+192-dim) + GO Biological Process (256-dim) + protein text TF-IDF (128-dim).
- **Random seeds:** `SPLIT_SEED = 42`; ensemble member seeds `42 + 101*m`; Stage 2 uniform random acquisition averaged over 5 fixed seeds `(42, 43, 44, 45, 46)`.
- **Confirmation:** Zero blind-holdout labels or targets touched preprocessing, HVG selection, priors, Ridge bases, or model training; `POST /predict` strictly withholds `observedDeltaY` (`observedAvailable=false`) on blind/unseen genes.

## 3. Quantitative table vs. mandatory baselines (`ArcInstitute/cell-eval2==0.22.0`)

| Dataset | Model | PDS (Cosine) | DES | dPearson (DEGs) | MAE | ALC-AUC (PDS) | Spearman rho | Target met? |
|---|---|---:|---:|---:|---:|---:|---:|:---:|
| **K562** | **Btwin Ridge + Residual MLP (10×)** | **0.731654** | **0.111665** | **0.615336** | **0.146712** | **0.687680** | **0.372678** | **Yes** |
| K562 | Ridge-Linear | 0.692523 | 0.096501 | 0.610044 | 0.149037 | — | — | Baseline |
| K562 | Uniform Random (5 seeds) | 0.699589 (R10) | — | — | 0.168456 (R10) | 0.687051 | — | Baseline |
| K562 | Perturbation-Mean | 0.500000 | 0.000000 | 0.474160 | 0.163142 | — | — | Baseline |
| K562 | Control (`delta-y = 0`) | 0.500000 | 0.000000 | -1.000000 | 0.166034 | — | — | Baseline |
| **RPE1** | **Btwin Ridge + Residual MLP (10×)** | **0.661429** | **0.231612** | 0.699546 | **0.234269** | **0.669638** | **0.436242** | **Yes** |
| RPE1 | Ridge-Linear | 0.642744 | 0.211316 | 0.708547 | 0.237145 | — | — | Baseline |
| RPE1 | Uniform Random (5 seeds) | 0.658441 (R10) | — | — | 0.268326 (R10) | 0.650666 | — | Baseline |
| RPE1 | Perturbation-Mean | 0.500000 | 0.004865 | 0.668946 | 0.263384 | — | — | Baseline |
| RPE1 | Control (`delta-y = 0`) | 0.500000 | 0.000000 | -1.000000 | 0.284539 | — | — | Baseline |
| **HepG2** | **Btwin Ridge + Residual MLP (10×)** | **0.652200** | **0.068800** | 0.696170 | **0.205656** | **0.653396** | **0.368024** | **Yes** |
| HepG2 | Ridge-Linear | 0.624213 | 0.057364 | 0.705917 | 0.206730 | — | — | Baseline |
| HepG2 | Uniform Random (5 seeds) | 0.656286 (R10) | — | — | 0.235351 (R10) | 0.651049 | — | Baseline |
| HepG2 | Perturbation-Mean | 0.500000 | 0.000000 | 0.646828 | 0.226601 | — | — | Baseline |
| HepG2 | Control (`delta-y = 0`) | 0.500000 | 0.000000 | -1.000000 | 0.237106 | — | — | Baseline |

- **Gate summary:** Across all 3 cell lines (K562, RPE1, HepG2), Btwin strictly beats Perturbation-Mean (`+0.2317`, `+0.1614`, `+0.1522` PDS), strictly beats Ridge-Linear on PDS, DES, and MAE (and beats Ridge on all 4 Stage 1 metrics on K562), strictly beats 5-seed Uniform Random Acquisition (`0.687680` vs `0.687051`, `0.669638` vs `0.650666`, `0.653396` vs `0.651049` ALC-AUC), and achieves strong positive uncertainty calibration (`Spearman rho = 0.3727`, `0.4362`, `0.3680`).

## 4. Ablation / failure analysis
- **Biggest gain from one change:** Expanding STRING v12 priors from `448` to `1,216` dims (adding full functional co-expression/pathway links + 1/2-hop diffusion) and scaling to a **10-member × 1024-dim × 3-block** OOF Ridge + Residual MLP ensemble with batch top-DEG Pearson loss raised K562 PDS (`0.7194 -> 0.7317`) & `dPearson_DEGs` (`0.5896 -> 0.6153`), RPE1 PDS (`0.6560 -> 0.6614`) & `dPearson_DEGs` (`0.6847 -> 0.6995`), and HepG2 PDS (`0.6152 -> 0.6522`) & DES (`0.0426 -> 0.0688`).
- **Known failure modes & edge cases:** Out-of-prior perturbations (`~1.5–2.4%`) fall back to `cov=0` with elevated epistemic uncertainty; raw RPE1 contains `253` `+inf` entries in `ATF3`/`CCL2` sanitized via 80% train-split medians; weak perturbations (`< 10` significant DEGs: `111/411` K562, `110/479` RPE1, `194/479` HepG2) are reference-unscorable in `cell_eval2.pearson_delta_degs`.

## 5. Hardware & runtime notes
- **GPU / Peak VRAM:** `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (FP16 AMP) — peak VRAM **`1,080.04 MB`** (K562), **`1,085.38 MB`** (RPE1), **`1,085.38 MB`** (HepG2), safely under the 4 GB target (6 GB GPU limit).
- **Runtimes & latency:** Stage 1 10-member ensemble train `291.89s` (K562) / `340.32s` (RPE1) / `340.66s` (HepG2); full Stage 1+2 benchmark `474.4s` / `529.4s` / `522.6s`. Live `/predict` latency `~12–85 ms/gene`; live 10-round active-learning loop executes in `< 30s`.
- **Offline readiness:** Compressed `.h5ad` bulk files, 80/20 splits, v2 STRING v12 + GO priors (`data/priors/`), and `.pt` checkpoints (`checkpoints/{k562,rpe1,hepg2}/residual_mlp_ensemble_80.pt`) are cached locally for 100% air-gapped execution.

## 6. Live demo reproducibility commands
```bash
# Reproduce K562, RPE1, and HepG2 80/20 splits, CUDA training, and Stage 1+2 evaluation:
PYTHONPATH=. backend/.venv/bin/python -m backend.ml.prepare_hepg2
PYTHONPATH=. backend/.venv/bin/python -m backend.ml.train_dataset --dataset k562
PYTHONPATH=. backend/.venv/bin/python -m backend.ml.train_dataset --dataset rpe1
PYTHONPATH=. backend/.venv/bin/python -m backend.ml.train_dataset --dataset hepg2

# Verify split hygiene, checkpoints, and FastAPI endpoints across all 3 datasets:
PYTHONPATH=. backend/.venv/bin/python backend/tests/test_ml_pipeline.py
PYTHONPATH=. backend/.venv/bin/python backend/tests/test_api_endpoints.py
```

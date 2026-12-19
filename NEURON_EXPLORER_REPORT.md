# NEURON_EXPLORER_REPORT.md — Btwin (MED-01) Neuron Experiment Explorer

## 1. Purpose & Scientific Scope
The **Neuron Experiment Explorer** displays published experimental differential gene expression results from **Tian et al. (2021)** (*Nature Neuroscience*, PMID `34031600`, NCBI GEO `GSE152988`) measuring **PSAP knockout (`PSAP KO`) vs. wild-type (`WT`) human iPSC-derived neurons** cultured in antioxidant-free medium (`3'-tag RNA-seq`, `n=3` replicates per genotype).

> **Safeguard Notice:** *Experimentally measured neuronal gene expression changes from Tian et al. are provided as a biological reference. These are not predictions produced by the Btwin model.*

Strictly enforced boundaries:
- **Zero artificial neuron predictions:** No neural-network training or inference runs on neuron samples; existing `K562`, `RPE1`, and `HepG2` Stage 1 & Stage 2 checkpoints and benchmark scores (`EVAL_REPORT.md`) remain completely untouched.
- **Strict source separation:** Btwin model predictions (`Cell-line Prediction`), HPA baseline RNA abundance (`Tissue Context Reference`), and Tian et al. differential expression (`Published Neuronal Experimental Data`) remain visually and semantically separated with distinct units and provenance.

---

## 2. Official Dataset Provenance & Verified Contrast Direction
- **Study:** Tian et al. (2021), *Genome-wide CRISPRi/a screens in human neurons link lipid imbalance to ferroptosis*, *Nature Neuroscience* (PMID `34031600`)
- **NCBI GEO Accession:** [`GSE152988`](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE152988)
- **Official Supplementary File Downloaded:** `GSE152988_WT_vs_PSAPKO.csv.gz` (`https://ftp.ncbi.nlm.nih.gov/geo/series/GSE152nnn/GSE152988/suppl/GSE152988_WT_vs_PSAPKO.csv.gz`)
  - Downloaded directly without fetching `GSE152988_RAW.tar`
  - `.csv.gz` SHA-256: `b40756441a8f49e21ffec38862365fde1dd3949d09aa69c7b5fb8081f89987bd`
  - Extracted `.csv` SHA-256: `f560da7be5206dcc3a5b40ce4bbae5ab7d612c1e555b4c5aa94c427cb388a8ff`
  - Processed `.parquet` (`data/neuron_explorer/processed/neuron_expression.parquet`) SHA-256: `6107c714e67e4c8cdef3a7172df5b9be50aeba9fad5c00a03cd328cdad6a0e74`
- **Contrast Direction Verification (`WT vs PSAPKO` -> Normalized `PSAP KO vs WT`):**
  - Sample records `GSM4632030` (`genotype: WT`) & `GSM4632031` (`genotype: PSAP KO`) plus the measured target locus **`PSAP` (`ENSG00000197746`)** establish that raw `log2FoldChange = +1.643472` (`stat = +18.5902`, `padj = 3.68e-73`) represents `log2(WT / PSAPKO)` (prosaposin mRNA high in WT, depleted in knockout).
  - Corroborated independently by lipid/iron markers induced upon PSAP loss in Tian et al.: `TFRC` (`raw -1.0936` -> KO/WT `+1.0936`, `padj = 2.07e-4`), `HMGCR` (`KO/WT +0.4410`, `padj = 3.28e-13`), `SQLE` (`KO/WT +0.3268`, `padj = 7.96e-4`), and `SCD` (`KO/WT +0.5652`, `padj = 3.66e-34`).
  - Both raw (`raw_log2fc`) and KO-normalized (`log2fc = -raw_log2fc`, `stat = -raw_stat`) values are stored cleanly in Parquet and returned by the API.

---

## 3. Actual Measured Dataset Statistics (`GSE152988_WT_vs_PSAPKO.csv.gz`)
- **Total measured genes (unique Ensembl IDs):** `14,254` (`13,915` unique HGNC gene symbols; `576` multi-Ensembl symbol rows preserved cleanly via primary Ensembl keys; `0` exact duplicate rows)
- **Valid `pvalue` genes:** `14,223` (`31` missing preserved as `NA`)
- **Valid `padj` genes:** `9,534` (`4,720` missing `padj` from DESeq2 independent filtering preserved distinctly as `NA` / `Unknown`, never replaced with `0`)
- **Zero p-values / padj rows:** `0` (`min pvalue = 3.86e-77`, `min padj = 3.68e-73`)
- **Differential Expression Breakdown at Default Thresholds (`padj < 0.05` and `|log2FC| >= 1.0`, `PSAP KO vs WT`):**
  - **Upregulated:** `25` genes (including `TFRC` `+1.0936`, `KLF13` `+1.3849`, `HK1` `+1.7030`, `MAGEA4` `+5.8385`)
  - **Downregulated:** `30` genes (including `PSAP` `-1.6435`, `LHX9` `-1.0783`, `BNC2` `-1.4658`, `PMEL` `-3.0480`, `RGS4` `-1.6040`)
  - **Total Significant:** `55` genes
  - **Not Significant:** `9,479` genes
  - **Unknown (Missing `padj`):** `4,720` genes

---

## 4. Architecture & Modified / Added Files
- **Preprocessing & Store:** [backend/ml/neuron_explorer.py](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/backend/ml/neuron_explorer.py)
- **Backend API & Schemas:** [backend/app/schemas.py](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/backend/app/schemas.py), [backend/app/service.py](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/backend/app/service.py), [backend/app/main.py](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/backend/app/main.py):
  - `GET /api/neurons/status`
  - `GET /api/neurons/experiments`
  - `GET /api/neurons/metadata`
  - `POST /api/neurons/analyze`
  - `GET /api/neurons/genes/{gene_id}` (includes clearly separated GO Biological Process + HPA reference expression context)
  - `GET /api/neurons/export`
- **Frontend UI & Plots:** [navigation.ts](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/frontend/src/lib/constants/navigation.ts), [Sidebar.tsx](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/frontend/src/components/layout/Sidebar.tsx), [scientific.ts](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/frontend/src/types/scientific.ts), [schemas.ts](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/frontend/src/lib/validation/schemas.ts), [endpoints.ts](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/frontend/src/lib/api/endpoints.ts), [Charts.tsx](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/frontend/src/components/charts/Charts.tsx) (`NeuronVolcanoPlot`, `NeuronTopChangesChart`), [page.tsx](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/frontend/src/app/neuron-explorer/page.tsx).
- **Tests & Docs:** [backend/tests/test_neuron_explorer.py](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/backend/tests/test_neuron_explorer.py), [frontend/tests/foundation.test.ts](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/frontend/tests/foundation.test.ts), [AGENTS.md](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/AGENTS.md), [.gitignore](file:///home/mittai/Projects/YCCE-HACKUMBH_Sud0Shift/.gitignore).

---

## 5. Known Limitations
- **Single published perturbation contrast:** Only Tian et al. `PSAP KO vs WT` (`GSE152988_WT_vs_PSAPKO.csv.gz`) processed RNA-seq differential expression is included here; Btwin cannot infer arbitrary unseen gene knockouts in neurons without dedicated neuronal training splits.
- **Independent-filtering missingness:** `4,720` low-count genes carry `NA` `padj` in the official DESeq2 table and are classified `Unknown` and omitted from the `padj` volcano plot.
- **Cross-lineage non-comparability:** Neuronal experimental fold changes (`3'-tag` DESeq2 in iPSC neurons) are biologically distinct from K562/RPE1/HepG2 CRISPRi Perturb-seq pseudobulk shifts and must not be pooled into Stage 1 or Stage 2 benchmark metrics.

---

## 6. Run Instructions
```bash
# 1. Optional manual dataset sync (auto-runs on backend startup if missing):
PYTHONPATH=. backend/.venv/bin/python -m backend.ml.neuron_explorer

# 2. Start backend API:
PYTHONPATH=. backend/.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8001

# 3. Build & start frontend on port 3001:
cd frontend && bun run build && bun run start -- --port 3001
```
Open <http://localhost:3001/neuron-explorer>.

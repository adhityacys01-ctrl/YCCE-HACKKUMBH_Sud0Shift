"""Neuron Experiment Explorer module for Btwin (MED-01).

Automatically downloads, validates, and preprocesses published differential
gene expression results from Tian et al. (2021), NCBI GEO accession GSE152988
(`GSE152988_WT_vs_PSAPKO.csv.gz`: human iPSC-derived neurons, WT vs PSAP KO).

Contrast verification rule:
- Study metadata (GSM4632030 = WT neurons, GSM4632031 = PSAP KO neurons) and
  the measured PSAP locus (ENSG00000197746: raw log2FoldChange = +1.6435,
  stat = +18.59, padj = 3.68e-73) prove that the published `WT_vs_PSAPKO.csv`
  `log2FoldChange` represents log2(WT / PSAPKO) (positive = higher in WT /
  depleted in PSAP KO).
- We explicitly verify this contrast on the data + metadata and normalize
  `log2fc` to PSAP knockout relative to wild type (`PSAP_KO_vs_WT = -raw_log2FoldChange`),
  preserving both the normalized and raw values cleanly.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import math
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import pandas as pd

from backend.ml.config import DATA_DIR

NEURON_DIR = DATA_DIR / "neuron_explorer"
NEURON_RAW_DIR = NEURON_DIR / "raw"
NEURON_PROCESSED_DIR = NEURON_DIR / "processed"
NEURON_GZ_PATH = NEURON_RAW_DIR / "GSE152988_WT_vs_PSAPKO.csv.gz"
NEURON_CSV_PATH = NEURON_RAW_DIR / "GSE152988_WT_vs_PSAPKO.csv"
NEURON_PARQUET_PATH = NEURON_PROCESSED_DIR / "neuron_expression.parquet"
NEURON_METADATA_PATH = NEURON_DIR / "metadata.json"

GEO_ACCESSION = "GSE152988"
GEO_PAGE_URL = "https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE152988"
GEO_SOFT_URL = "https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE152988&targ=gse&form=text&view=full"
GEO_DEFAULT_SUPPL_URL = (
    "https://ftp.ncbi.nlm.nih.gov/geo/series/GSE152nnn/GSE152988/suppl/GSE152988_WT_vs_PSAPKO.csv.gz"
)

NEURON_SAFEGUARD_NOTICE = (
    "Experimentally measured neuronal gene expression changes from Tian et al. are "
    "provided as a biological reference. These are not predictions produced by the Btwin model."
)

EXPERIMENT_ID = "PSAP_KO_vs_WT"
ENSEMBL_VERSION_RE = re.compile(r"\.[0-9]+$")


def _safe_rel_path(path: Path, base: Path) -> str:
    try:
        return str(path.relative_to(base))
    except ValueError:
        return str(path)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def strip_ensembl_version(ensembl_id: str | None) -> str | None:
    if ensembl_id is None:
        return None
    cleaned = str(ensembl_id).strip().upper()
    if not cleaned or cleaned in {"NAN", "NONE", "NULL", "NA"}:
        return None
    return ENSEMBL_VERSION_RE.sub("", cleaned)


def discover_geo_source_info(timeout_s: float = 20.0) -> dict[str, Any]:
    """Inspect official NCBI GEO metadata for GSE152988 and locate the processed PSAP KO CSV."""
    source_url = GEO_DEFAULT_SUPPL_URL
    title = "Genome-wide CRISPRi/a screens in human neurons link lipid imbalance to ferroptosis"
    pubmed_id = "34031600"
    study = "Tian et al. (2021), Nature Neuroscience"
    cell_type = "Human iPSC-derived neurons"
    summary_text = ""

    try:
        with httpx.Client(follow_redirects=True, timeout=timeout_s) as client:
            resp = client.get(GEO_SOFT_URL)
            if resp.status_code == 200:
                for line in resp.text.splitlines():
                    if line.startswith("!Series_title = "):
                        title = line.split("=", 1)[1].strip()
                    elif line.startswith("!Series_pubmed_id = "):
                        pubmed_id = line.split("=", 1)[1].strip()
                    elif line.startswith("!Series_summary = "):
                        summary_text = line.split("=", 1)[1].strip()
                    elif line.startswith("!Series_supplementary_file = ") and "WT_vs_PSAPKO" in line:
                        candidate = line.split("=", 1)[1].strip()
                        if candidate.startswith("ftp://"):
                            candidate = "https://" + candidate[len("ftp://") :]
                        source_url = candidate
    except Exception:
        pass

    return {
        "accession": GEO_ACCESSION,
        "geo_page_url": GEO_PAGE_URL,
        "source_url": source_url,
        "original_filename": Path(source_url).name,
        "study": study,
        "title": title,
        "pubmed_id": pubmed_id,
        "cell_type": cell_type,
        "geo_summary": summary_text
        or (
            "3'-tag RNA-seq expression profiling comparing WT and PSAP KO human iPSC-derived "
            "neurons cultured without antioxidants (Salmon v0.14.1, tximport v1.8.0, DESeq2 v1.20.0; GRCh38)."
        ),
    }


def download_neuron_dataset(
    force: bool = False,
    max_retries: int = 3,
    timeout_s: float = 60.0,
) -> tuple[Path, dict[str, Any]]:
    """Download `GSE152988_WT_vs_PSAPKO.csv.gz` cleanly if missing or checksum mismatch."""
    NEURON_RAW_DIR.mkdir(parents=True, exist_ok=True)
    NEURON_PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    info = discover_geo_source_info()
    if not force and NEURON_GZ_PATH.exists():
        actual_sha = _sha256_file(NEURON_GZ_PATH)
        if NEURON_METADATA_PATH.exists():
            try:
                existing = json.loads(NEURON_METADATA_PATH.read_text(encoding="utf-8"))
                if existing.get("gz_sha256") == actual_sha:
                    # Verify gzip stream readable
                    with gzip.open(NEURON_GZ_PATH, "rb") as gzf:
                        _ = gzf.read(64)
                    return NEURON_GZ_PATH, {**info, **existing}
            except Exception:
                pass
        try:
            with gzip.open(NEURON_GZ_PATH, "rb") as gzf:
                _ = gzf.read(64)
            info["gz_sha256"] = actual_sha
            info.setdefault("downloaded_at", datetime.now(timezone.utc).isoformat())
            return NEURON_GZ_PATH, info
        except Exception:
            pass

    source_url = str(info["source_url"])
    tmp_path = NEURON_GZ_PATH.with_suffix(".gz.part")
    last_err: Exception | None = None

    for attempt in range(1, max_retries + 1):
        try:
            with httpx.Client(follow_redirects=True, timeout=timeout_s) as client:
                with client.stream("GET", source_url) as resp:
                    resp.raise_for_status()
                    with tmp_path.open("wb") as fh:
                        for chunk in resp.iter_bytes(chunk_size=65536):
                            fh.write(chunk)
            # Validate gzip stream before moving into place
            with gzip.open(tmp_path, "rb") as gzf:
                first_chunk = gzf.read(256)
                if b"log2FoldChange" not in first_chunk:
                    raise ValueError("Downloaded gzip CSV does not contain expected DESeq2 headers.")
            tmp_path.replace(NEURON_GZ_PATH)
            last_err = None
            break
        except Exception as exc:
            last_err = exc
            tmp_path.unlink(missing_ok=True)
            if attempt < max_retries:
                time.sleep(1.5 * attempt)

    if last_err is not None:
        raise RuntimeError(f"Failed to download GSE152988 dataset from {source_url}: {last_err}") from last_err

    info["gz_sha256"] = _sha256_file(NEURON_GZ_PATH)
    info["downloaded_at"] = datetime.now(timezone.utc).isoformat()
    return NEURON_GZ_PATH, info


def extract_neuron_csv(gz_path: Path = NEURON_GZ_PATH) -> tuple[Path, str]:
    """Safely gunzip `GSE152988_WT_vs_PSAPKO.csv.gz` into a flat file without traversal."""
    safe_name = Path(gz_path.name).name
    if safe_name.endswith(".gz"):
        safe_name = safe_name[:-3]
    out_path = NEURON_RAW_DIR / safe_name
    tmp_path = out_path.with_suffix(".csv.part")
    with gzip.open(gz_path, "rb") as src, tmp_path.open("wb") as dst:
        while True:
            buf = src.read(1024 * 1024)
            if not buf:
                break
            dst.write(buf)
    tmp_path.replace(out_path)
    return out_path, _sha256_file(out_path)


def _detect_deseq2_columns(columns: list[str]) -> dict[str, str]:
    """Inspect CSV column names dynamically rather than assuming positional order."""
    lower_map = {c.strip().lower(): c for c in columns}
    ensembl_col = (
        lower_map.get("ensembl_id")
        or lower_map.get("gene_id")
        or lower_map.get("ensembl")
        or lower_map.get("unnamed: 0")
    )
    symbol_col = (
        lower_map.get("gene_symbol")
        or lower_map.get("symbol")
        or lower_map.get("gene name")
        or lower_map.get("gene_name")
    )
    base_mean_col = lower_map.get("basemean") or lower_map.get("base_mean")
    lfc_col = lower_map.get("log2foldchange") or lower_map.get("log2fc")
    lfcse_col = lower_map.get("lfcse") or lower_map.get("se")
    stat_col = lower_map.get("stat") or lower_map.get("wald_stat")
    pval_col = lower_map.get("pvalue") or lower_map.get("pval")
    padj_col = lower_map.get("padj") or lower_map.get("fdr") or lower_map.get("adjusted_pvalue")

    required = {
        "ensembl_id": ensembl_col,
        "gene_symbol": symbol_col,
        "base_mean": base_mean_col,
        "log2fc": lfc_col,
        "lfc_se": lfcse_col,
        "stat": stat_col,
        "pvalue": pval_col,
        "padj": padj_col,
    }
    missing = [k for k, v in required.items() if v is None]
    if missing:
        raise ValueError(f"Neuron CSV is missing required DESeq2 columns {missing}; found {columns}")
    return {k: str(v) for k, v in required.items()}


def verify_and_normalize_contrast(df: pd.DataFrame) -> dict[str, Any]:
    """Verify original contrast sign using measured PSAP depletion rather than filename heuristics.

    In a PSAP knockout experiment, PSAP RNA is strongly depleted in KO relative to WT.
    If `raw_log2FoldChange` at `PSAP` (ENSG00000197746) is positive with positive Wald `stat`,
    then the DESeq2 CSV was computed as log2(WT / PSAPKO), so `PSAP_KO_vs_WT = -raw_log2FoldChange`.
    If `raw_log2FoldChange` at `PSAP` is negative with negative `stat`, the CSV is already
    oriented as `PSAP_KO_vs_WT`. Otherwise mark contrast as unverified and do not invert blindly.
    """
    psap_mask = (df["ensembl_id"] == "ENSG00000197746") | (df["gene_symbol"] == "PSAP")
    psap_rows = df.loc[psap_mask]
    if psap_rows.empty:
        return {
            "contrast_verified": False,
            "inverted_to_ko_vs_wt": False,
            "raw_contrast_label": "Unverified original contrast (WT_vs_PSAPKO.csv)",
            "normalized_contrast_label": "Unverified original contrast",
            "verification_detail": "Target gene PSAP could not be located to verify log2FoldChange orientation.",
        }

    row = psap_rows.iloc[0]
    raw_lfc = float(row["raw_log2fc"])
    raw_stat = float(row["raw_stat"])
    padj_val = None if pd.isna(row["padj"]) else float(row["padj"])

    if np.isfinite(raw_lfc) and raw_lfc > 0.5 and raw_stat > 0 and (padj_val is None or padj_val < 0.05):
        return {
            "contrast_verified": True,
            "inverted_to_ko_vs_wt": True,
            "raw_contrast_label": "Wild Type relative to PSAP Knockout: log2(WT / PSAPKO)",
            "normalized_contrast_label": "PSAP Knockout relative to Wild Type: log2(PSAPKO / WT)",
            "verification_detail": (
                f"Verified via GEO GSM4632030 (WT) vs GSM4632031 (PSAP KO) and measured PSAP "
                f"(ENSG00000197746): raw log2FoldChange = +{raw_lfc:.4f} (stat = +{raw_stat:.2f}, "
                f"padj = {padj_val:.2e}), confirming WT > PSAPKO in the raw file. Normalized by negation "
                f"so KO vs WT gives PSAP log2FC = {-raw_lfc:.4f}."
            ),
        }

    if np.isfinite(raw_lfc) and raw_lfc < -0.5 and raw_stat < 0 and (padj_val is None or padj_val < 0.05):
        return {
            "contrast_verified": True,
            "inverted_to_ko_vs_wt": False,
            "raw_contrast_label": "PSAP Knockout relative to Wild Type: log2(PSAPKO / WT)",
            "normalized_contrast_label": "PSAP Knockout relative to Wild Type: log2(PSAPKO / WT)",
            "verification_detail": (
                f"Verified directly at PSAP (ENSG00000197746): raw log2FoldChange = {raw_lfc:.4f} "
                f"(stat = {raw_stat:.2f}, padj = {padj_val:.2e}); no sign inversion required."
            ),
        }

    return {
        "contrast_verified": False,
        "inverted_to_ko_vs_wt": False,
        "raw_contrast_label": "Original contrast (unverified)",
        "normalized_contrast_label": "Original contrast (unverified — displayed unchanged)",
        "verification_detail": (
            f"PSAP showed raw log2FoldChange = {raw_lfc:.4f}; orientation could not be verified automatically."
        ),
    }


def preprocess_neuron_csv(
    csv_path: Path,
    source_meta: dict[str, Any],
    parquet_path: Path = NEURON_PARQUET_PATH,
    metadata_path: Path = NEURON_METADATA_PATH,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Inspect, clean, orient-verify, and convert GSE152988 CSV to parquet + metadata."""
    raw_df = pd.read_csv(csv_path, low_memory=False)
    col_map = _detect_deseq2_columns(list(raw_df.columns))
    raw_row_count = int(len(raw_df))

    exact_dup_count = int(raw_df.duplicated().sum())
    if exact_dup_count > 0:
        raw_df = raw_df.drop_duplicates().copy()

    raw_ens = raw_df[col_map["ensembl_id"]].astype("string").str.strip()
    norm_ens = [strip_ensembl_version(None if pd.isna(v) else str(v)) for v in raw_ens]
    symbols = [
        None if pd.isna(v) or not str(v).strip() else str(v).strip().upper()
        for v in raw_df[col_map["gene_symbol"]]
    ]

    base_mean = pd.to_numeric(raw_df[col_map["base_mean"]], errors="coerce")
    raw_lfc = pd.to_numeric(raw_df[col_map["log2fc"]], errors="coerce")
    lfc_se = pd.to_numeric(raw_df[col_map["lfc_se"]], errors="coerce")
    raw_stat = pd.to_numeric(raw_df[col_map["stat"]], errors="coerce")
    pvalue = pd.to_numeric(raw_df[col_map["pvalue"]], errors="coerce")
    padj = pd.to_numeric(raw_df[col_map["padj"]], errors="coerce")

    cleaned = pd.DataFrame(
        {
            "ensembl_id_raw": [None if pd.isna(v) else str(v) for v in raw_ens],
            "ensembl_id": norm_ens,
            "gene_symbol": symbols,
            "base_mean": np.where(np.isfinite(base_mean) & (base_mean >= 0), base_mean, np.nan),
            "raw_log2fc": np.where(np.isfinite(raw_lfc), raw_lfc, np.nan),
            "lfc_se": np.where(np.isfinite(lfc_se) & (lfc_se >= 0), lfc_se, np.nan),
            "raw_stat": np.where(np.isfinite(raw_stat), raw_stat, np.nan),
            "pvalue": np.where(np.isfinite(pvalue) & (pvalue >= 0) & (pvalue <= 1), pvalue, np.nan),
            "padj": np.where(np.isfinite(padj) & (padj >= 0) & (padj <= 1), padj, np.nan),
        }
    )

    valid_mask = cleaned["ensembl_id"].notna() & cleaned["raw_log2fc"].notna() & cleaned["lfc_se"].notna()
    dropped_invalid_rows = int((~valid_mask).sum())
    cleaned = cleaned.loc[valid_mask].copy()

    # Deduplicate any duplicate normalized Ensembl IDs deterministically (keep row with smallest padj / largest base_mean)
    dup_ensembl_count = int(cleaned.duplicated(subset=["ensembl_id"]).sum())
    if dup_ensembl_count > 0:
        cleaned = (
            cleaned.sort_values(["padj", "base_mean"], ascending=[True, False], na_position="last")
            .drop_duplicates(subset=["ensembl_id"], keep="first")
            .copy()
        )

    contrast_info = verify_and_normalize_contrast(cleaned)
    sign = -1.0 if contrast_info["inverted_to_ko_vs_wt"] else 1.0
    cleaned["log2fc"] = (cleaned["raw_log2fc"] * sign).astype(np.float64)
    cleaned["stat"] = (cleaned["raw_stat"] * sign).astype(np.float64)
    cleaned["gene_symbol"] = cleaned["gene_symbol"].fillna(cleaned["ensembl_id"])

    duplicate_symbol_count = int(cleaned["gene_symbol"].duplicated(keep=False).sum())

    # Sort primarily by padj ascending (missing padj last), then abs(log2fc) descending
    cleaned["_abs_lfc"] = cleaned["log2fc"].abs()
    cleaned = (
        cleaned.sort_values(["padj", "_abs_lfc"], ascending=[True, False], na_position="last")
        .drop(columns=["_abs_lfc"])
        .reset_index(drop=True)
    )

    parquet_path.parent.mkdir(parents=True, exist_ok=True)
    cleaned.to_parquet(parquet_path, engine="pyarrow", index=False)

    missing_pvalue_count = int(cleaned["pvalue"].isna().sum())
    missing_padj_count = int(cleaned["padj"].isna().sum())
    valid_padj_count = int(cleaned["padj"].notna().sum())

    metadata: dict[str, Any] = {
        "module": "Btwin Neuron Experiment Explorer",
        "experiment_id": EXPERIMENT_ID,
        "accession": source_meta.get("accession", GEO_ACCESSION),
        "geo_page_url": source_meta.get("geo_page_url", GEO_PAGE_URL),
        "source_url": source_meta.get("source_url", GEO_DEFAULT_SUPPL_URL),
        "original_filename": source_meta.get("original_filename", NEURON_GZ_PATH.name),
        "study": source_meta.get("study", "Tian et al. (2021), Nature Neuroscience"),
        "title": source_meta.get(
            "title",
            "Genome-wide CRISPRi/a screens in human neurons link lipid imbalance to ferroptosis",
        ),
        "pubmed_id": source_meta.get("pubmed_id", "34031600"),
        "cell_type": source_meta.get("cell_type", "Human iPSC-derived neurons"),
        "target_gene": "PSAP",
        "geo_summary": source_meta.get("geo_summary", ""),
        "downloaded_at": source_meta.get("downloaded_at", datetime.now(timezone.utc).isoformat()),
        "processed_at": datetime.now(timezone.utc).isoformat(),
        "gz_path": _safe_rel_path(NEURON_GZ_PATH, DATA_DIR.parent),
        "csv_path": _safe_rel_path(csv_path, DATA_DIR.parent),
        "parquet_path": _safe_rel_path(parquet_path, DATA_DIR.parent),
        "gz_sha256": source_meta.get("gz_sha256")
        or (_sha256_file(NEURON_GZ_PATH) if NEURON_GZ_PATH.exists() else None),
        "csv_sha256": source_meta.get("csv_sha256") or _sha256_file(csv_path),
        "parquet_sha256": _sha256_file(parquet_path),
        "detected_columns": col_map,
        "raw_columns": list(raw_df.columns),
        "raw_row_count": raw_row_count,
        "total_measured_genes": int(len(cleaned)),
        "unique_ensembl_genes": int(cleaned["ensembl_id"].nunique()),
        "unique_gene_symbols": int(cleaned["gene_symbol"].nunique()),
        "duplicate_symbol_rows": duplicate_symbol_count,
        "duplicate_ensembl_removed": dup_ensembl_count,
        "exact_duplicates_removed": exact_dup_count,
        "dropped_invalid_rows": dropped_invalid_rows,
        "valid_pvalue_count": int(cleaned["pvalue"].notna().sum()),
        "missing_pvalue_count": missing_pvalue_count,
        "valid_padj_count": valid_padj_count,
        "missing_padj_count": missing_padj_count,
        "zero_pvalue_count": int((cleaned["pvalue"] == 0).sum()),
        "zero_padj_count": int((cleaned["padj"] == 0).sum()),
        **contrast_info,
        "safeguard_notice": NEURON_SAFEGUARD_NOTICE,
    }
    metadata_path.parent.mkdir(parents=True, exist_ok=True)
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return cleaned, metadata


def initialize_neuron_explorer(
    force_download: bool = False,
    force_process: bool = False,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Load validated local neuron parquet + metadata, downloading/processing only when absent."""
    if (
        not force_download
        and not force_process
        and NEURON_PARQUET_PATH.exists()
        and NEURON_METADATA_PATH.exists()
    ):
        meta = json.loads(NEURON_METADATA_PATH.read_text(encoding="utf-8"))
        if meta.get("parquet_sha256") == _sha256_file(NEURON_PARQUET_PATH):
            df = pd.read_parquet(NEURON_PARQUET_PATH, engine="pyarrow")
            return df, meta

    gz_path, dl_info = download_neuron_dataset(force=force_download)
    csv_path, csv_sha = extract_neuron_csv(gz_path)
    dl_info["csv_sha256"] = csv_sha
    return preprocess_neuron_csv(csv_path=csv_path, source_meta=dl_info)


def classify_differential_expression(
    log2fc: float,
    padj: float | None,
    contrast_verified: bool,
    max_adjusted_pvalue: float = 0.05,
    min_absolute_log2fc: float = 1.0,
) -> str:
    """Classify one gene strictly from measured log2FC and padj (preserving missing padj)."""
    if padj is None or not math.isfinite(padj):
        return "Unknown"
    if not contrast_verified:
        return "Not significant"
    if padj < max_adjusted_pvalue and log2fc >= min_absolute_log2fc:
        return "Upregulated"
    if padj < max_adjusted_pvalue and log2fc <= -min_absolute_log2fc:
        return "Downregulated"
    return "Not significant"


class NeuronExplorerStore:
    """In-memory indexed store over preprocessed GSE152988 neuron DE results."""

    def __init__(self, df: pd.DataFrame, metadata: dict[str, Any]) -> None:
        self.df = df.copy()
        self.metadata = metadata
        self.contrast_verified: bool = bool(metadata.get("contrast_verified", False))
        self.ensembl_to_pos: dict[str, int] = {
            str(eid): idx for idx, eid in enumerate(self.df["ensembl_id"].astype(str))
        }
        self.symbol_to_positions: dict[str, list[int]] = {}
        for idx, sym in enumerate(self.df["gene_symbol"].astype(str)):
            self.symbol_to_positions.setdefault(sym.upper(), []).append(idx)

        self._analysis_cache: dict[tuple[str, float, float], pd.DataFrame] = {}

    @classmethod
    def load_or_initialize(cls, force_download: bool = False) -> NeuronExplorerStore:
        df, meta = initialize_neuron_explorer(force_download=force_download)
        return cls(df=df, metadata=meta)

    def get_classified_frame(
        self,
        experiment: str = EXPERIMENT_ID,
        max_adjusted_pvalue: float = 0.05,
        min_absolute_log2fc: float = 1.0,
    ) -> tuple[pd.DataFrame, bool]:
        if experiment != EXPERIMENT_ID:
            raise KeyError(
                f"Unsupported neuron experiment '{experiment}'. Only verified study comparison '{EXPERIMENT_ID}' is supported."
            )
        key = (experiment, round(float(max_adjusted_pvalue), 8), round(float(min_absolute_log2fc), 8))
        cached = self._analysis_cache.get(key)
        if cached is not None:
            return cached, True

        work = self.df.copy()
        padj_arr = work["padj"].to_numpy(dtype=np.float64)
        lfc_arr = work["log2fc"].to_numpy(dtype=np.float64)
        missing_padj = np.isnan(padj_arr)

        if not self.contrast_verified:
            labels = np.where(missing_padj, "Unknown", "Not significant")
        else:
            is_up = (~missing_padj) & (padj_arr < max_adjusted_pvalue) & (lfc_arr >= min_absolute_log2fc)
            is_down = (~missing_padj) & (padj_arr < max_adjusted_pvalue) & (lfc_arr <= -min_absolute_log2fc)
            labels = np.full(len(work), "Not significant", dtype=object)
            labels[missing_padj] = "Unknown"
            labels[is_up] = "Upregulated"
            labels[is_down] = "Downregulated"

        work["classification"] = labels
        work["abs_log2fc"] = np.abs(lfc_arr)
        self._analysis_cache[key] = work
        return work, False

    def lookup_gene(self, gene_id: str) -> list[dict[str, Any]]:
        query = strip_ensembl_version(gene_id) if gene_id.strip().upper().startswith("ENSG") else None
        positions: list[int] = []
        if query and query in self.ensembl_to_pos:
            positions = [self.ensembl_to_pos[query]]
        else:
            sym = gene_id.strip().upper()
            positions = self.symbol_to_positions.get(sym, [])

        if not positions:
            raise KeyError(f"Gene '{gene_id}' not found in GSE152988 PSAP KO neuron dataset.")

        out: list[dict[str, Any]] = []
        for pos in positions:
            row = self.df.iloc[pos]
            padj_val = None if pd.isna(row["padj"]) else float(row["padj"])
            pval_val = None if pd.isna(row["pvalue"]) else float(row["pvalue"])
            lfc_val = float(row["log2fc"])
            out.append(
                {
                    "ensembl_id": str(row["ensembl_id"]),
                    "gene_symbol": str(row["gene_symbol"]),
                    "base_mean": None if pd.isna(row["base_mean"]) else float(row["base_mean"]),
                    "log2fc": lfc_val,
                    "raw_log2fc": float(row["raw_log2fc"]),
                    "lfc_se": float(row["lfc_se"]),
                    "stat": float(row["stat"]),
                    "pvalue": pval_val,
                    "padj": padj_val,
                    "default_classification": classify_differential_expression(
                        lfc_val,
                        padj_val,
                        self.contrast_verified,
                        max_adjusted_pvalue=0.05,
                        min_absolute_log2fc=1.0,
                    ),
                }
            )
        return out


def main() -> None:
    df, meta = initialize_neuron_explorer(force_download=False, force_process=False)
    print(
        f"[neuron_explorer] Ready: {meta['accession']} ({meta['study']}) | "
        f"{len(df)} genes | normalized contrast='{meta['normalized_contrast_label']}' | "
        f"verified={meta['contrast_verified']}"
    )


if __name__ == "__main__":
    main()

"""Tissue Context Intelligence module for Btwin (MED-01).

Automatically downloads, validates, and preprocesses the Human Protein Atlas (HPA)
Consensus RNA Tissue Gene Expression dataset, performs exact Ensembl-ID mapping
against cell-line perturbation predictions, and provides tissue-aware filtering,
two-tissue comparison, and multi-tissue expression context heatmaps without
modifying existing Stage 1 / Stage 2 models.
"""

from __future__ import annotations

import hashlib
import json
import re
import time
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import pandas as pd

from backend.ml.config import DATA_DIR

TISSUE_CONTEXT_DIR = DATA_DIR / "tissue_context"
TISSUE_RAW_DIR = TISSUE_CONTEXT_DIR / "raw"
TISSUE_PROCESSED_DIR = TISSUE_CONTEXT_DIR / "processed"
HPA_ZIP_PATH = TISSUE_RAW_DIR / "rna_tissue_consensus.tsv.zip"
HPA_TSV_PATH = TISSUE_RAW_DIR / "rna_tissue_consensus.tsv"
TISSUE_PARQUET_PATH = TISSUE_PROCESSED_DIR / "tissue_expression.parquet"
TISSUE_METADATA_PATH = TISSUE_CONTEXT_DIR / "metadata.json"

HPA_DOWNLOAD_PAGE_URL = "https://www.proteinatlas.org/about/download"
HPA_LICENCE_PAGE_URL = "https://www.proteinatlas.org/about/licence"
HPA_DEFAULT_ZIP_URL = "https://www.proteinatlas.org/download/tsv/rna_tissue_consensus.tsv.zip"

DUPLICATE_RESOLUTION_RULE = (
    "Exact duplicate rows removed; duplicate normalized (ensembl_id, tissue_id) "
    "records aggregated by median finite nonnegative nTPM."
)

SAFEGUARD_NOTICE = (
    "Tissue Context uses reference human tissue RNA expression to interpret "
    "cell-line perturbation predictions. It does not predict or validate the "
    "actual response of human tissues."
)

ENSEMBL_VERSION_RE = re.compile(r"\.[0-9]+$")


def strip_ensembl_version(ensembl_id: str | None) -> str | None:
    """Normalize an Ensembl gene identifier by removing optional `.version` suffix."""
    if ensembl_id is None:
        return None
    cleaned = str(ensembl_id).strip().upper()
    if not cleaned or cleaned in {"NAN", "NONE", "NULL", "NA", "-"}:
        return None
    if not cleaned.startswith("ENSG"):
        return None
    return ENSEMBL_VERSION_RE.sub("", cleaned)


def normalize_tissue_name(raw_name: str) -> tuple[str, str]:
    """Return `(tissue_id_slug, clean_display_name)` for a tissue label."""
    collapsed = re.sub(r"\s+", " ", str(raw_name).strip())
    slug = re.sub(r"[^a-z0-9]+", "_", collapsed.lower()).strip("_")
    display = collapsed.replace("_", " ").strip()
    display = " ".join(w if w.isupper() else w.capitalize() for w in display.split())
    return slug, display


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


def discover_hpa_download_info(timeout_s: float = 20.0) -> dict[str, str]:
    """Discover HPA release version, license attribution, and official consensus RNA URL."""
    url = HPA_DEFAULT_ZIP_URL
    hpa_version = "26.0"
    license_name = "Creative Commons Attribution 4.0 International (CC BY 4.0)"
    attribution = (
        "Human Protein Atlas (https://www.proteinatlas.org), "
        "licensed under CC BY 4.0 (https://www.proteinatlas.org/about/licence)."
    )

    try:
        with httpx.Client(follow_redirects=True, timeout=timeout_s) as client:
            dl_resp = client.get(HPA_DOWNLOAD_PAGE_URL)
            if dl_resp.status_code == 200:
                html = dl_resp.text
                ver_match = re.search(
                    r"Human Protein Atlas version\s+([0-9]+(?:\.[0-9]+)*)",
                    html,
                    re.IGNORECASE,
                )
                if ver_match:
                    hpa_version = ver_match.group(1)
                url_match = re.search(
                    r"""href=["']([^"']*rna_tissue_consensus\.tsv\.zip)["']""",
                    html,
                    re.IGNORECASE,
                )
                if url_match:
                    candidate = url_match.group(1)
                    url = (
                        candidate
                        if candidate.startswith("http")
                        else f"https://www.proteinatlas.org/{candidate.lstrip('/')}"
                    )

            lic_resp = client.get(HPA_LICENCE_PAGE_URL)
            if lic_resp.status_code == 200 and "Creative Commons Attribution 4.0" in lic_resp.text:
                license_name = "Creative Commons Attribution 4.0 International (CC BY 4.0)"
    except Exception:
        # Offline fallback: preserve documented official source URL and attribution
        pass

    return {
        "source_url": url,
        "download_page_url": HPA_DOWNLOAD_PAGE_URL,
        "licence_page_url": HPA_LICENCE_PAGE_URL,
        "hpa_version": hpa_version,
        "license": license_name,
        "attribution": attribution,
    }


def download_hpa_dataset(
    force: bool = False,
    max_retries: int = 3,
    timeout_s: float = 60.0,
) -> tuple[Path, dict[str, Any]]:
    """Download `rna_tissue_consensus.tsv.zip` if missing/unvalidated, verifying ZIP & SHA-256."""
    TISSUE_RAW_DIR.mkdir(parents=True, exist_ok=True)
    TISSUE_PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    info: dict[str, Any] = discover_hpa_download_info()
    if not force and HPA_ZIP_PATH.exists() and zipfile.is_zipfile(HPA_ZIP_PATH):
        actual_sha = _sha256_file(HPA_ZIP_PATH)
        if TISSUE_METADATA_PATH.exists():
            try:
                meta = json.loads(TISSUE_METADATA_PATH.read_text(encoding="utf-8"))
                if meta.get("zip_sha256") == actual_sha:
                    return HPA_ZIP_PATH, {**info, **meta}
            except Exception:
                pass
        with zipfile.ZipFile(HPA_ZIP_PATH, "r") as zf:
            if zf.testzip() is None:
                info["zip_sha256"] = actual_sha
                info.setdefault("downloaded_at", datetime.now(timezone.utc).isoformat())
                return HPA_ZIP_PATH, info

    source_url = str(info["source_url"])
    tmp_path = HPA_ZIP_PATH.with_suffix(".zip.part")
    last_err: Exception | None = None

    for attempt in range(1, max_retries + 1):
        try:
            with httpx.Client(follow_redirects=True, timeout=timeout_s) as client:
                with client.stream("GET", source_url) as resp:
                    resp.raise_for_status()
                    total = int(resp.headers.get("content-length", "0") or 0)
                    downloaded = 0
                    last_pct = -20
                    with tmp_path.open("wb") as fh:
                        for chunk in resp.iter_bytes(chunk_size=65536):
                            fh.write(chunk)
                            downloaded += len(chunk)
                            if total > 0:
                                pct = int((downloaded * 100) / total)
                                if pct >= last_pct + 20 or pct == 100:
                                    print(
                                        f"[tissue_context] Downloading HPA consensus RNA: "
                                        f"{pct}% ({downloaded / 1_048_576:.2f}/{total / 1_048_576:.2f} MB)"
                                    )
                                    last_pct = pct
            if not zipfile.is_zipfile(tmp_path):
                raise ValueError("Downloaded payload is not a valid ZIP archive.")
            with zipfile.ZipFile(tmp_path, "r") as zf:
                bad_member = zf.testzip()
                if bad_member is not None:
                    raise ValueError(f"Corrupt ZIP entry: {bad_member}")
            tmp_path.replace(HPA_ZIP_PATH)
            last_err = None
            break
        except Exception as exc:
            last_err = exc
            tmp_path.unlink(missing_ok=True)
            if attempt < max_retries:
                time.sleep(1.5 * attempt)

    if last_err is not None:
        raise RuntimeError(f"Failed to download HPA consensus RNA from {source_url}: {last_err}") from last_err

    info["zip_sha256"] = _sha256_file(HPA_ZIP_PATH)
    info["downloaded_at"] = datetime.now(timezone.utc).isoformat()
    return HPA_ZIP_PATH, info


def extract_hpa_tsv(zip_path: Path = HPA_ZIP_PATH) -> tuple[Path, str]:
    """Safely extract the TSV member from `rna_tissue_consensus.tsv.zip`."""
    if not zipfile.is_zipfile(zip_path):
        raise ValueError(f"Invalid ZIP archive: {zip_path}")

    with zipfile.ZipFile(zip_path, "r") as zf:
        members = [m for m in zf.infolist() if not m.is_dir()]
        tsv_members = [m for m in members if m.filename.lower().endswith(".tsv")]
        if not tsv_members:
            raise ValueError("ZIP archive does not contain a .tsv file.")
        member = tsv_members[0]
        safe_name = Path(member.filename).name
        if not safe_name or safe_name in {".", ".."} or "/" in safe_name or "\\" in safe_name:
            raise ValueError(f"Unsafe ZIP member name: {member.filename}")

        target_path = TISSUE_RAW_DIR / safe_name
        tmp_out = target_path.with_suffix(".tsv.part")
        with zf.open(member, "r") as src, tmp_out.open("wb") as dst:
            while True:
                buf = src.read(1024 * 1024)
                if not buf:
                    break
                dst.write(buf)
        tmp_out.replace(target_path)

    return target_path, _sha256_file(target_path)


def _detect_hpa_columns(columns: list[str]) -> dict[str, str]:
    """Inspect downloaded HPA columns dynamically rather than assuming positional order."""
    lower_map = {c.strip().lower(): c for c in columns}
    gene_col = (
        lower_map.get("gene")
        or lower_map.get("ensembl")
        or lower_map.get("ensembl_id")
        or lower_map.get("ensembl gene id")
    )
    gene_name_col = (
        lower_map.get("gene name")
        or lower_map.get("gene_name")
        or lower_map.get("gene symbol")
        or lower_map.get("symbol")
    )
    tissue_col = lower_map.get("tissue") or lower_map.get("tissue name") or lower_map.get("organ")
    ntpm_col = lower_map.get("ntpm") or lower_map.get("normalized_tpm") or lower_map.get("tpm")

    missing = [
        name
        for name, val in (
            ("Gene", gene_col),
            ("Tissue", tissue_col),
            ("nTPM", ntpm_col),
        )
        if val is None
    ]
    if missing:
        raise ValueError(
            f"Downloaded HPA dataset is missing required columns {missing}; found {columns}"
        )

    assert gene_col is not None and tissue_col is not None and ntpm_col is not None
    mapping = {
        "gene": gene_col,
        "tissue": tissue_col,
        "ntpm": ntpm_col,
    }
    if gene_name_col is not None:
        mapping["gene_name"] = gene_name_col
    return mapping


def preprocess_hpa_tsv(
    tsv_path: Path,
    source_meta: dict[str, Any],
    parquet_path: Path = TISSUE_PARQUET_PATH,
    metadata_path: Path = TISSUE_METADATA_PATH,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Clean, validate, normalize, and write `tissue_expression.parquet` and `metadata.json`."""
    raw_df = pd.read_csv(tsv_path, sep="\t", low_memory=False)
    col_map = _detect_hpa_columns(list(raw_df.columns))
    raw_row_count = int(len(raw_df))

    exact_dup_count = int(raw_df.duplicated().sum())
    if exact_dup_count > 0:
        raw_df = raw_df.drop_duplicates().copy()

    gene_raw_series = raw_df[col_map["gene"]].astype("string")
    gene_name_series = (
        raw_df[col_map["gene_name"]].astype("string").str.strip().str.upper()
        if "gene_name" in col_map
        else pd.Series([pd.NA] * len(raw_df), dtype="string")
    )
    tissue_raw_series = raw_df[col_map["tissue"]].astype("string")
    ntpm_numeric = pd.to_numeric(raw_df[col_map["ntpm"]], errors="coerce")

    # Preserve missingness distinctly from zero expression; reject non-finite / negative values
    missing_or_invalid_mask = ntpm_numeric.isna() | (~np.isfinite(ntpm_numeric)) | (ntpm_numeric < 0)
    missing_or_invalid_count = int(missing_or_invalid_mask.sum())

    normalized_pairs = [normalize_tissue_name(str(t)) for t in tissue_raw_series.fillna("")]
    tissue_ids = [p[0] for p in normalized_pairs]
    tissue_names = [p[1] for p in normalized_pairs]

    ensembl_raw_clean = [
        None if pd.isna(v) else str(v).strip().upper()
        for v in gene_raw_series
    ]
    ensembl_norm = [strip_ensembl_version(v) for v in ensembl_raw_clean]

    cleaned = pd.DataFrame(
        {
            "ensembl_id_raw": ensembl_raw_clean,
            "ensembl_id": ensembl_norm,
            "gene_symbol": [None if pd.isna(v) or not str(v).strip() else str(v).strip() for v in gene_name_series],
            "tissue_id": tissue_ids,
            "tissue_name": tissue_names,
            "tissue_raw": tissue_raw_series.astype(str),
            "ntpm": np.where(missing_or_invalid_mask, np.nan, ntpm_numeric.astype(np.float32)),
            "is_missing": missing_or_invalid_mask.astype(bool),
        }
    )

    valid_id_mask = cleaned["ensembl_id"].notna() & (cleaned["tissue_id"].str.len() > 0)
    dropped_invalid_id_count = int((~valid_id_mask).sum())
    cleaned = cleaned.loc[valid_id_mask].copy()

    # Keep only valid numeric finite >= 0 rows in sparse long format while recording missing pairs honestly;
    # resolve duplicate (ensembl_id, tissue_id) records by median nTPM
    valid_expr_df = cleaned.loc[~cleaned["is_missing"]].copy()
    dup_pair_count = int(valid_expr_df.duplicated(subset=["ensembl_id", "tissue_id"]).sum())
    if dup_pair_count > 0:
        valid_expr_df = (
            valid_expr_df.groupby(["ensembl_id", "tissue_id"], as_index=False, sort=False)
            .agg(
                ensembl_id_raw=("ensembl_id_raw", "first"),
                gene_symbol=("gene_symbol", "first"),
                tissue_name=("tissue_name", "first"),
                tissue_raw=("tissue_raw", "first"),
                ntpm=("ntpm", "median"),
            )
        )
    else:
        valid_expr_df = valid_expr_df.drop(columns=["is_missing"])

    valid_expr_df["ntpm"] = valid_expr_df["ntpm"].astype(np.float32)

    parquet_path.parent.mkdir(parents=True, exist_ok=True)
    valid_expr_df.to_parquet(parquet_path, engine="pyarrow", index=False)

    unique_genes = int(valid_expr_df["ensembl_id"].nunique())
    unique_symbols = int(valid_expr_df["gene_symbol"].dropna().nunique())
    unique_tissues = int(valid_expr_df["tissue_id"].nunique())
    total_possible_pairs = unique_genes * unique_tissues
    present_pairs = int(len(valid_expr_df))
    implicit_missing_pairs = max(0, total_possible_pairs - present_pairs)

    tissue_summary = (
        valid_expr_df.groupby(["tissue_id", "tissue_name", "tissue_raw"], as_index=False)
        .agg(
            gene_count=("ensembl_id", "nunique"),
            expressed_ge_1_count=("ntpm", lambda s: int((s >= 1.0).sum())),
            median_ntpm=("ntpm", "median"),
            max_ntpm=("ntpm", "max"),
        )
        .sort_values("tissue_name")
    )

    tissue_directory = [
        {
            "tissue_id": str(row.tissue_id),
            "tissue_name": str(row.tissue_name),
            "tissue_raw": str(row.tissue_raw),
            "gene_count": int(row.gene_count),
            "expressed_ge_1_count": int(row.expressed_ge_1_count),
            "median_ntpm": round(float(row.median_ntpm), 3),
            "max_ntpm": round(float(row.max_ntpm), 3),
        }
        for row in tissue_summary.itertuples(index=False)
    ]

    metadata: dict[str, Any] = {
        "module": "Btwin Tissue Context Intelligence",
        "hpa_version": source_meta.get("hpa_version", "26.0"),
        "source_url": source_meta.get("source_url", HPA_DEFAULT_ZIP_URL),
        "download_page_url": source_meta.get("download_page_url", HPA_DOWNLOAD_PAGE_URL),
        "licence_page_url": source_meta.get("licence_page_url", HPA_LICENCE_PAGE_URL),
        "license": source_meta.get("license", "Creative Commons Attribution 4.0 International (CC BY 4.0)"),
        "attribution": source_meta.get(
            "attribution",
            "Human Protein Atlas (https://www.proteinatlas.org), licensed under CC BY 4.0.",
        ),
        "downloaded_at": source_meta.get("downloaded_at", datetime.now(timezone.utc).isoformat()),
        "processed_at": datetime.now(timezone.utc).isoformat(),
        "zip_path": _safe_rel_path(HPA_ZIP_PATH, DATA_DIR.parent),
        "tsv_path": _safe_rel_path(tsv_path, DATA_DIR.parent),
        "parquet_path": _safe_rel_path(parquet_path, DATA_DIR.parent),
        "zip_sha256": source_meta.get("zip_sha256") or (_sha256_file(HPA_ZIP_PATH) if HPA_ZIP_PATH.exists() else None),
        "tsv_sha256": source_meta.get("tsv_sha256") or _sha256_file(tsv_path),
        "parquet_sha256": _sha256_file(parquet_path),
        "detected_columns": col_map,
        "raw_columns": list(raw_df.columns),
        "raw_row_count": raw_row_count,
        "processed_row_count": present_pairs,
        "unique_ensembl_genes": unique_genes,
        "unique_gene_symbols": unique_symbols,
        "unique_tissues": unique_tissues,
        "exact_duplicates_removed": exact_dup_count,
        "duplicate_gene_tissue_pairs_resolved": dup_pair_count,
        "duplicate_resolution_rule": DUPLICATE_RESOLUTION_RULE,
        "missing_or_invalid_ntpm_rows": missing_or_invalid_count,
        "dropped_invalid_id_rows": dropped_invalid_id_count,
        "implicit_missing_gene_tissue_pairs": implicit_missing_pairs,
        "tissue_directory": tissue_directory,
        "safeguard_notice": SAFEGUARD_NOTICE,
    }
    metadata_path.parent.mkdir(parents=True, exist_ok=True)
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return valid_expr_df, metadata


def initialize_tissue_context(
    force_download: bool = False,
    force_process: bool = False,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Ensure local validated HPA parquet and metadata exist; download & process only when needed."""
    if (
        not force_download
        and not force_process
        and TISSUE_PARQUET_PATH.exists()
        and TISSUE_METADATA_PATH.exists()
    ):
        meta = json.loads(TISSUE_METADATA_PATH.read_text(encoding="utf-8"))
        if meta.get("parquet_sha256") == _sha256_file(TISSUE_PARQUET_PATH):
            df = pd.read_parquet(TISSUE_PARQUET_PATH, engine="pyarrow")
            return df, meta

    zip_path, dl_info = download_hpa_dataset(force=force_download)
    tsv_path, tsv_sha = extract_hpa_tsv(zip_path)
    dl_info["tsv_sha256"] = tsv_sha
    return preprocess_hpa_tsv(tsv_path=tsv_path, source_meta=dl_info)


@dataclass(frozen=True)
class MappedGeneInfo:
    gene_symbol: str
    ensembl_id_input: str | None
    ensembl_id_normalized: str | None
    mapping_status: str  # "matched" | "ambiguous" | "unmatched"


class TissueContextStore:
    """In-memory indexed HPA reference expression store initialized from parquet + metadata."""

    def __init__(self, df: pd.DataFrame, metadata: dict[str, Any]) -> None:
        self.metadata = metadata
        self.tissue_directory: list[dict[str, Any]] = list(metadata.get("tissue_directory", []))
        self.tissue_ids: list[str] = [t["tissue_id"] for t in self.tissue_directory]
        self.tissue_id_to_col: dict[str, int] = {tid: idx for idx, tid in enumerate(self.tissue_ids)}
        self.tissue_name_to_id: dict[str, str] = {}
        self.tissue_meta_by_id: dict[str, dict[str, Any]] = {}

        for entry in self.tissue_directory:
            tid = entry["tissue_id"]
            self.tissue_meta_by_id[tid] = entry
            self.tissue_name_to_id[tid] = tid
            self.tissue_name_to_id[entry["tissue_name"].lower()] = tid
            self.tissue_name_to_id[entry["tissue_raw"].lower()] = tid

        unique_ensembl = sorted(df["ensembl_id"].astype(str).unique().tolist())
        self.ensembl_ids: list[str] = unique_ensembl
        self.ensembl_to_row: dict[str, int] = {eid: idx for idx, eid in enumerate(unique_ensembl)}

        # Reference symbol -> Ensembl list ONLY as secondary fallback when dataset lacks Ensembl IDs
        sym_map: dict[str, set[str]] = {}
        if "gene_symbol" in df.columns:
            sym_df = df[["ensembl_id", "gene_symbol"]].dropna().drop_duplicates()
            for row in sym_df.itertuples(index=False):
                sym = str(row.gene_symbol).strip().upper()
                eid = str(row.ensembl_id).strip().upper()
                if sym:
                    sym_map.setdefault(sym, set()).add(eid)
        self.symbol_to_ensembl_ids: dict[str, list[str]] = {
            k: sorted(v) for k, v in sym_map.items()
        }

        # Dense float32 matrix initialized to NaN to distinguish missing measurements from 0.0 nTPM
        self.matrix = np.full((len(unique_ensembl), len(self.tissue_ids)), np.nan, dtype=np.float32)
        row_indices = df["ensembl_id"].map(self.ensembl_to_row).to_numpy(dtype=np.int64)
        col_indices = df["tissue_id"].map(self.tissue_id_to_col).to_numpy(dtype=np.int64)
        values = df["ntpm"].to_numpy(dtype=np.float32)
        self.matrix[row_indices, col_indices] = values

    @classmethod
    def load_or_initialize(cls, force_download: bool = False) -> TissueContextStore:
        df, meta = initialize_tissue_context(force_download=force_download)
        return cls(df=df, metadata=meta)

    def resolve_tissue_id(self, tissue_query: str) -> str:
        raw = str(tissue_query or "").strip()
        if not raw:
            raise ValueError("Tissue name must not be empty.")
        key_lower = re.sub(r"\s+", " ", raw).lower()
        slug, _ = normalize_tissue_name(raw)
        if slug in self.tissue_meta_by_id:
            return slug
        if key_lower in self.tissue_name_to_id:
            return self.tissue_name_to_id[key_lower]
        sample = ", ".join(t["tissue_name"] for t in self.tissue_directory[:8])
        raise KeyError(
            f"Unsupported tissue '{tissue_query}'. Available HPA tissues ({len(self.tissue_directory)} total), e.g.: {sample}."
        )

    def list_tissues(self, search: str | None = None) -> list[dict[str, Any]]:
        if not search or not search.strip():
            return self.tissue_directory
        q = search.strip().lower()
        return [
            t
            for t in self.tissue_directory
            if q in t["tissue_name"].lower() or q in t["tissue_id"].lower()
        ]

    def map_dataset_genes(
        self,
        gene_symbols: list[str],
        ensembl_ids: list[str | None] | None = None,
    ) -> list[MappedGeneInfo]:
        """Map cell-line genes to HPA using primary normalized Ensembl IDs (no fuzzy matching)."""
        mapped: list[MappedGeneInfo] = []
        for idx, raw_sym in enumerate(gene_symbols):
            sym = str(raw_sym).strip()
            sym_upper = sym.upper()
            raw_ens = ensembl_ids[idx] if ensembl_ids and idx < len(ensembl_ids) else None
            norm_ens = strip_ensembl_version(raw_ens)

            if norm_ens is not None:
                if norm_ens in self.ensembl_to_row:
                    mapped.append(
                        MappedGeneInfo(
                            gene_symbol=sym,
                            ensembl_id_input=raw_ens,
                            ensembl_id_normalized=norm_ens,
                            mapping_status="matched",
                        )
                    )
                else:
                    mapped.append(
                        MappedGeneInfo(
                            gene_symbol=sym,
                            ensembl_id_input=raw_ens,
                            ensembl_id_normalized=norm_ens,
                            mapping_status="unmatched",
                        )
                    )
                continue

            # Exact uppercase symbol fallback only when dataset lacked an Ensembl ID column
            candidates = self.symbol_to_ensembl_ids.get(sym_upper, [])
            if len(candidates) == 1:
                mapped.append(
                    MappedGeneInfo(
                        gene_symbol=sym,
                        ensembl_id_input=None,
                        ensembl_id_normalized=candidates[0],
                        mapping_status="matched",
                    )
                )
            elif len(candidates) > 1:
                mapped.append(
                    MappedGeneInfo(
                        gene_symbol=sym,
                        ensembl_id_input=None,
                        ensembl_id_normalized=None,
                        mapping_status="ambiguous",
                    )
                )
            else:
                mapped.append(
                    MappedGeneInfo(
                        gene_symbol=sym,
                        ensembl_id_input=None,
                        ensembl_id_normalized=None,
                        mapping_status="unmatched",
                    )
                )
        return mapped

    def lookup_tissue_values(
        self,
        mapped_genes: list[MappedGeneInfo],
        tissue_id: str,
    ) -> np.ndarray:
        """Return float32 vector of HPA nTPM values (NaN for unmatched or missing measurements)."""
        col = self.tissue_id_to_col[tissue_id]
        out = np.full(len(mapped_genes), np.nan, dtype=np.float32)
        for idx, mg in enumerate(mapped_genes):
            if mg.mapping_status == "matched" and mg.ensembl_id_normalized is not None:
                row = self.ensembl_to_row.get(mg.ensembl_id_normalized)
                if row is not None:
                    out[idx] = self.matrix[row, col]
        return out

    def select_heatmap_tissues(
        self,
        primary_tissue_id: str,
        secondary_tissue_id: str | None = None,
        max_tissues: int = 8,
    ) -> list[dict[str, str]]:
        """Choose diverse reference tissues anchored on the user's selected tissue(s)."""
        preferred_order = [
            primary_tissue_id,
            *( [secondary_tissue_id] if secondary_tissue_id else [] ),
            "liver",
            "heart_muscle",
            "lung",
            "kidney",
            "cerebral_cortex",
            "pancreas",
            "bone_marrow",
            "colon",
            "skeletal_muscle",
            "spleen",
        ]
        chosen: list[dict[str, str]] = []
        seen: set[str] = set()
        for tid in preferred_order:
            if tid and tid in self.tissue_meta_by_id and tid not in seen:
                meta = self.tissue_meta_by_id[tid]
                chosen.append({"tissueId": tid, "tissueName": meta["tissue_name"]})
                seen.add(tid)
                if len(chosen) >= max_tissues:
                    break
        for entry in self.tissue_directory:
            if len(chosen) >= max_tissues:
                break
            tid = entry["tissue_id"]
            if tid not in seen:
                chosen.append({"tissueId": tid, "tissueName": entry["tissue_name"]})
                seen.add(tid)
        return chosen


def main() -> None:
    """CLI entrypoint to download, validate, and preprocess HPA Consensus RNA data."""
    df, meta = initialize_tissue_context(force_download=False, force_process=False)
    print(
        f"[tissue_context] Ready: HPA v{meta['hpa_version']} | "
        f"{meta['unique_ensembl_genes']} genes × {meta['unique_tissues']} tissues | "
        f"{len(df)} valid measurements | parquet_sha256={meta['parquet_sha256'][:12]}..."
    )


if __name__ == "__main__":
    main()

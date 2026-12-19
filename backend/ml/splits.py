"""Leakage-free 80% train/dev and 20% separate blind holdout splitter for K562 / RPE1."""

from __future__ import annotations

import hashlib
import json
import warnings
from pathlib import Path

import anndata as ad
import numpy as np
import pandas as pd

from backend.ml.config import (
    BLIND_HOLDOUT_FRACTION,
    DATA_RAW_DIR,
    DATA_SPLITS_DIR,
    DATASETS,
    SPLIT_SEED,
    TOP_HVG_COUNT,
    TRAIN_DEV_FRACTION,
)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _extract_target_gene(obs_label: str) -> str:
    """Parse Replogle bulk index `<id>_<GENE>_<promoter>_<ensg>` -> `<GENE>`."""
    if "non-targeting" in obs_label.lower():
        return "non-targeting"
    parts = obs_label.split("_")
    if len(parts) >= 2:
        return parts[1].strip().upper()
    return obs_label.strip().upper()


def create_dataset_splits(
    dataset_id: str = "k562",
    seed: int = SPLIT_SEED,
    train_fraction: float = TRAIN_DEV_FRACTION,
    hvg_count: int = TOP_HVG_COUNT,
    force: bool = False,
) -> dict[str, object]:
    """Split raw bulk AnnData by unique perturbation gene into 80% train/dev and 20% blind holdout.

    Top-K HVG selection is computed strictly on the 80% train/dev partition so zero
    blind-holdout information touches preprocessing or feature selection.
    """
    if dataset_id not in DATASETS:
        raise ValueError(f"Unknown dataset_id {dataset_id!r}. Available: {list(DATASETS)}")
    spec = DATASETS[dataset_id]
    raw_path = DATA_RAW_DIR / spec.filename
    if not raw_path.exists():
        raise FileNotFoundError(f"Raw dataset not found: {raw_path}")

    out_dir = DATA_SPLITS_DIR / dataset_id
    train_path = out_dir / "train_dev_80.h5ad"
    blind_path = out_dir / "blind_holdout_20.h5ad"
    manifest_path = out_dir / "split_manifest.json"
    hvg_path = out_dir / "top2000_hvg_genes.json"

    if not force and train_path.exists() and blind_path.exists() and manifest_path.exists():
        return json.loads(manifest_path.read_text(encoding="utf-8"))

    out_dir.mkdir(parents=True, exist_ok=True)
    adata = ad.read_h5ad(raw_path)

    # Deduplicate var gene_name cleanly (keep highest clean_mean / mean if duplicate symbol)
    var_df = adata.var.copy()
    var_df["symbol"] = var_df["gene_name"].astype(str).str.strip().str.upper()
    var_df["ensembl_id"] = var_df.index.astype(str)
    sort_col = "clean_mean" if "clean_mean" in var_df.columns else "mean"
    keep_mask = (
        var_df.assign(_order=np.arange(len(var_df)))
        .sort_values(by=sort_col, ascending=False)
        .drop_duplicates(subset=["symbol"], keep="first")
        ["_order"]
        .sort_values()
        .to_numpy()
    )
    adata = adata[:, keep_mask].copy()
    adata.var["ensembl_id"] = adata.var.index.astype(str)
    adata.var_names = adata.var["gene_name"].astype(str).str.strip().str.upper()
    adata.var_names_make_unique()

    # Separate control rows vs perturbed rows
    raw_labels = adata.obs.index.astype(str).tolist()
    parsed_genes = [_extract_target_gene(lbl) for lbl in raw_labels]
    adata.obs["target_gene"] = parsed_genes

    is_ctrl = adata.obs["target_gene"] == "non-targeting"
    ctrl_adata = adata[is_ctrl].copy()
    ctrl_adata.obs["split"] = "control"
    ctrl_adata.obs["target"] = "non-targeting"

    pert_adata = adata[~is_ctrl].copy()
    x_pert = np.asarray(pert_adata.X, dtype=np.float32)
    x_pert = np.where(np.isfinite(x_pert), x_pert, np.nan)

    # Aggregate multiple promoters (e.g. P1/P2) per unique target gene symbol
    gene_series = pert_adata.obs["target_gene"].astype(str).tolist()
    grouped_indices: dict[str, list[int]] = {}
    for idx, g in enumerate(gene_series):
        grouped_indices.setdefault(g, []).append(idx)

    unique_genes = sorted(grouped_indices.keys())
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", category=RuntimeWarning)
        agg_x = np.stack([np.nanmean(x_pert[grouped_indices[g]], axis=0) for g in unique_genes], axis=0).astype(
            np.float32
        )
    agg_obs = pd.DataFrame(
        {
            "target": unique_genes,
            "target_gene": unique_genes,
            "n_constructs": [len(grouped_indices[g]) for g in unique_genes],
        },
        index=pd.Index(unique_genes, name="target"),
    )

    # Deterministic 80% / 20% split over unique target genes
    rng = np.random.default_rng(seed)
    perm = rng.permutation(len(unique_genes))
    n_train = int(round(train_fraction * len(unique_genes)))
    train_idx = np.sort(perm[:n_train])
    blind_idx = np.sort(perm[n_train:])

    train_genes = [unique_genes[i] for i in train_idx]
    blind_genes = [unique_genes[i] for i in blind_idx]
    assert set(train_genes).isdisjoint(set(blind_genes)), "Leakage detected between 80% and 20% splits!"

    # Sanitize any non-finite (+/-inf -> NaN) entries strictly using 80% train_dev finite medians
    train_x = agg_x[train_idx].copy()
    blind_x = agg_x[blind_idx].copy()
    ctrl_x = np.asarray(ctrl_adata.X, dtype=np.float32)
    ctrl_x = np.where(np.isfinite(ctrl_x), ctrl_x, np.nan)

    with warnings.catch_warnings():
        warnings.simplefilter("ignore", category=RuntimeWarning)
        train_col_fill = np.nanmedian(train_x, axis=0).astype(np.float32)
    train_col_fill = np.where(np.isfinite(train_col_fill), train_col_fill, np.float32(0.0))

    if not np.isfinite(train_x).all():
        train_x = np.where(np.isfinite(train_x), train_x, train_col_fill[None, :])
    if not np.isfinite(blind_x).all():
        blind_x = np.where(np.isfinite(blind_x), blind_x, train_col_fill[None, :])
    if not np.isfinite(ctrl_x).all():
        ctrl_x = np.where(np.isfinite(ctrl_x), ctrl_x, train_col_fill[None, :])

    # Compute top-K HVGs STRICTLY on train_dev_80 perturbations (zero blind leakage)
    gene_var = train_x.var(axis=0)
    top_hvg_indices = np.sort(np.argsort(gene_var)[-min(hvg_count, agg_x.shape[1]) :])
    top_hvg_genes = [str(adata.var_names[i]) for i in top_hvg_indices]

    var_subset = adata.var.iloc[top_hvg_indices].copy()
    var_subset.index.name = "gene_symbol"
    var_subset["is_top_hvg"] = True
    var_subset["train_dev_variance"] = gene_var[top_hvg_indices].astype(np.float32)

    # Construct separate 80% train/dev and 20% blind holdout AnnData objects (top 2000 HVGs + controls)
    ctrl_x_hvg = ctrl_x[:, top_hvg_indices]
    ctrl_obs = pd.DataFrame(
        {
            "target": ["non-targeting"] * ctrl_adata.n_obs,
            "target_gene": ["non-targeting"] * ctrl_adata.n_obs,
            "n_constructs": [1] * ctrl_adata.n_obs,
            "split": ["control"] * ctrl_adata.n_obs,
        },
        index=pd.Index(ctrl_adata.obs.index.astype(str), name="obs_id"),
    )

    train_obs = agg_obs.iloc[train_idx].copy()
    train_obs.index.name = "obs_id"
    train_obs["split"] = "train_dev"
    train_ad = ad.AnnData(
        X=np.vstack([train_x[:, top_hvg_indices], ctrl_x_hvg]).astype(np.float32),
        obs=pd.concat([train_obs, ctrl_obs], axis=0),
        var=var_subset.copy(),
    )
    train_ad.uns["dataset_id"] = dataset_id
    train_ad.uns["split"] = "train_dev_80"
    train_ad.uns["split_seed"] = int(seed)

    blind_obs = agg_obs.iloc[blind_idx].copy()
    blind_obs.index.name = "obs_id"
    blind_obs["split"] = "blind_holdout"
    blind_ad = ad.AnnData(
        X=np.vstack([blind_x[:, top_hvg_indices], ctrl_x_hvg]).astype(np.float32),
        obs=pd.concat([blind_obs, ctrl_obs], axis=0),
        var=var_subset.copy(),
    )
    blind_ad.uns["dataset_id"] = dataset_id
    blind_ad.uns["split"] = "blind_holdout_20"
    blind_ad.uns["split_seed"] = int(seed)

    train_ad.write_h5ad(train_path)
    blind_ad.write_h5ad(blind_path)
    hvg_path.write_text(json.dumps(top_hvg_genes, indent=2), encoding="utf-8")

    manifest = {
        "dataset_id": dataset_id,
        "cell_line": spec.cell_line,
        "raw_filename": spec.filename,
        "raw_sha256": _sha256_file(raw_path),
        "split_seed": int(seed),
        "train_fraction": float(train_fraction),
        "blind_fraction": float(round(1.0 - train_fraction, 4)),
        "hvg_count": len(top_hvg_genes),
        "total_unique_perturbations": len(unique_genes),
        "train_dev_count": len(train_genes),
        "blind_holdout_count": len(blind_genes),
        "control_count": int(ctrl_adata.n_obs),
        "zero_overlap_verified": set(train_genes).isdisjoint(set(blind_genes)),
        "train_dev_path": str(train_path),
        "train_dev_sha256": _sha256_file(train_path),
        "blind_holdout_path": str(blind_path),
        "blind_holdout_sha256": _sha256_file(blind_path),
        "hvg_genes_path": str(hvg_path),
        "train_dev_genes": train_genes,
        "blind_holdout_genes": blind_genes,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest

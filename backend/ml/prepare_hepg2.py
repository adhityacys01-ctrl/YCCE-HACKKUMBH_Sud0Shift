"""Leakage-free streaming single-cell -> normalized pseudobulk compression (< 50 MB) and 80/20 split builder for HepG2."""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path

import anndata as ad
import numpy as np
import pandas as pd
from scipy import sparse

from backend.ml.config import DATA_RAW_DIR, DATA_SPLITS_DIR, SPLIT_SEED, TOP_HVG_COUNT, TRAIN_DEV_FRACTION


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def prepare_hepg2_bulk_and_splits(
    raw_sc_filename: str = "NadigOConner2024_hepg2.h5ad",
    bulk_filename: str = "hepg2_normalized_bulk.h5ad",
    seed: int = SPLIT_SEED,
    train_fraction: float = TRAIN_DEV_FRACTION,
    hvg_count: int = TOP_HVG_COUNT,
    chunk_size: int = 15_000,
) -> dict[str, object]:
    t0 = time.perf_counter()
    raw_sc_path = DATA_RAW_DIR / raw_sc_filename
    if not raw_sc_path.exists():
        raise FileNotFoundError(f"Raw HepG2 single-cell file missing: {raw_sc_path}")

    print(f"[Btwin:HepG2] Streaming single-cell dataset (backed='r'): {raw_sc_path}", flush=True)
    adata = ad.read_h5ad(raw_sc_path, backed="r")

    # 1. Deduplicate var by uppercased gene_name (keep highest mean)
    var_df = adata.var.copy()
    var_df["symbol"] = var_df["gene_name"].astype(str).str.strip().str.upper()
    sort_col = "mean" if "mean" in var_df.columns else var_df.columns[0]
    keep_mask = (
        var_df.assign(_order=np.arange(len(var_df)))
        .sort_values(by=sort_col, ascending=False)
        .drop_duplicates(subset=["symbol"], keep="first")
        ["_order"]
        .sort_values()
        .to_numpy()
    )
    var_kept = var_df.iloc[keep_mask].copy()
    if "ensembl_gene_id" in var_kept.columns:
        var_kept["ensembl_id"] = var_kept["ensembl_gene_id"].astype(str)
    else:
        var_kept["ensembl_id"] = var_kept.index.astype(str)
    var_kept["gene_name"] = var_kept["symbol"]
    var_kept.index = pd.Index(var_kept["gene_name"].tolist(), name="gene_symbol")

    n_cells, _ = adata.shape
    n_genes_kept = len(keep_mask)

    # 2. Build cell-to-pseudobulk group indices from obs
    obs_df = adata.obs[["gene_name", "ensembl_gene_id", "gene_transcript", "is_control"]].copy()
    is_ctrl_arr = (
        obs_df["is_control"].astype(bool)
        | (obs_df["gene_name"].astype(str).str.lower() == "non-targeting")
    ).to_numpy()

    ctrl_transcripts = obs_df.loc[is_ctrl_arr, "gene_transcript"].astype(str).tolist()
    uniq_ctrl_labels = sorted(set(ctrl_transcripts))
    ctrl_label_to_row = {lbl: i for i, lbl in enumerate(uniq_ctrl_labels)}

    pert_genes_all = obs_df["gene_name"].astype(str).str.strip().str.upper().tolist()
    pert_ensg_all = obs_df["ensembl_gene_id"].astype(str).tolist()
    pert_transcripts_all = obs_df["gene_transcript"].astype(str).tolist()

    unique_genes = sorted({g for g, is_c in zip(pert_genes_all, is_ctrl_arr) if not is_c})
    gene_to_row = {g: i for i, g in enumerate(unique_genes)}
    gene_to_ensg: dict[str, str] = {}
    gene_to_n_constructs: dict[str, set[str]] = {}

    cell_group_idx = np.empty(n_cells, dtype=np.int32)
    for idx in range(n_cells):
        if is_ctrl_arr[idx]:
            cell_group_idx[idx] = ctrl_label_to_row[pert_transcripts_all[idx]]
        else:
            g = pert_genes_all[idx]
            cell_group_idx[idx] = gene_to_row[g]
            if g not in gene_to_ensg:
                gene_to_ensg[g] = pert_ensg_all[idx]
            gene_to_n_constructs.setdefault(g, set()).add(pert_transcripts_all[idx])

    n_ctrl_groups = len(uniq_ctrl_labels)
    n_pert_groups = len(unique_genes)

    ctrl_sum = np.zeros(n_genes_kept, dtype=np.float64)
    ctrl_sq_sum = np.zeros(n_genes_kept, dtype=np.float64)
    n_ctrl_cells = 0
    ctrl_counts = np.zeros(n_ctrl_groups, dtype=np.int64)
    pert_counts = np.zeros(n_pert_groups, dtype=np.int64)
    ctrl_bulk_sum = np.zeros((n_ctrl_groups, n_genes_kept), dtype=np.float64)
    pert_bulk_sum = np.zeros((n_pert_groups, n_genes_kept), dtype=np.float64)

    # 3. Stream per-cell normalize_total(1e4) + log1p in chunks (low RAM, zero leakage)
    for start in range(0, n_cells, chunk_size):
        end = min(start + chunk_size, n_cells)
        x_chunk = adata.X[start:end]
        if sparse.issparse(x_chunk):
            x_csr = x_chunk.tocsr()[:, keep_mask].astype(np.float32)
        else:
            x_csr = sparse.csr_matrix(np.asarray(x_chunk, dtype=np.float32)[:, keep_mask])

        row_sums = np.asarray(x_csr.sum(axis=1)).ravel()
        scale = np.where(row_sums > 0.0, 1e4 / np.maximum(row_sums, 1e-8), 0.0).astype(np.float32)
        if x_csr.nnz > 0:
            x_csr.data *= np.repeat(scale, np.diff(x_csr.indptr))
            np.log1p(x_csr.data, out=x_csr.data)

        chunk_ctrl_mask = is_ctrl_arr[start:end]
        chunk_groups = cell_group_idx[start:end]

        if chunk_ctrl_mask.any():
            xc = x_csr[chunk_ctrl_mask]
            cg = chunk_groups[chunk_ctrl_mask]
            n_ctrl_cells += xc.shape[0]
            ctrl_sum += np.asarray(xc.sum(axis=0)).ravel()
            ctrl_sq_sum += np.asarray(xc.power(2).sum(axis=0)).ravel()
            np.add.at(ctrl_counts, cg, 1)
            c_ind = sparse.csr_matrix(
                (np.ones(xc.shape[0], dtype=np.float64), (cg, np.arange(xc.shape[0]))),
                shape=(n_ctrl_groups, xc.shape[0]),
            )
            ctrl_bulk_sum += (c_ind @ xc).toarray()

        chunk_pert_mask = ~chunk_ctrl_mask
        if chunk_pert_mask.any():
            xp = x_csr[chunk_pert_mask]
            pg = chunk_groups[chunk_pert_mask]
            np.add.at(pert_counts, pg, 1)
            p_ind = sparse.csr_matrix(
                (np.ones(xp.shape[0], dtype=np.float64), (pg, np.arange(xp.shape[0]))),
                shape=(n_pert_groups, xp.shape[0]),
            )
            pert_bulk_sum += (p_ind @ xp).toarray()

        print(f"[Btwin:HepG2] Processed {end}/{n_cells} cells ({time.perf_counter() - t0:.1f}s)", flush=True)

    if adata.file is not None:
        adata.file.close()

    ctrl_cell_mean = (ctrl_sum / max(1, n_ctrl_cells)).astype(np.float32)
    ctrl_sq_mean = (ctrl_sq_sum / max(1, n_ctrl_cells)).astype(np.float32)
    ctrl_cell_std = np.sqrt(np.maximum(ctrl_sq_mean - ctrl_cell_mean**2, 0.0)).astype(np.float32)
    safe_ctrl_std = np.maximum(ctrl_cell_std, np.float32(0.10))

    ctrl_bulk_log1p = (ctrl_bulk_sum / np.maximum(ctrl_counts[:, None], 1)).astype(np.float32)
    pert_bulk_log1p = (pert_bulk_sum / np.maximum(pert_counts[:, None], 1)).astype(np.float32)

    ctrl_bulk_z = ((ctrl_bulk_log1p - ctrl_cell_mean[None, :]) / safe_ctrl_std[None, :]).astype(np.float32)
    pert_bulk_z = ((pert_bulk_log1p - ctrl_cell_mean[None, :]) / safe_ctrl_std[None, :]).astype(np.float32)
    assert np.isfinite(ctrl_bulk_z).all() and np.isfinite(pert_bulk_z).all()

    # 4. Deterministic 80% / 20% split over unique target genes (seed=42)
    rng = np.random.default_rng(seed)
    perm = rng.permutation(len(unique_genes))
    n_train = int(round(train_fraction * len(unique_genes)))
    train_idx = np.sort(perm[:n_train])
    blind_idx = np.sort(perm[n_train:])

    train_genes = [unique_genes[i] for i in train_idx]
    blind_genes = [unique_genes[i] for i in blind_idx]
    assert set(train_genes).isdisjoint(set(blind_genes)), "Leakage detected between 80% and 20% HepG2 splits!"

    # 5. Select top-2000 HVGs STRICTLY on 80% train_dev perturbations (zero blind leakage)
    train_x_full = pert_bulk_z[train_idx]
    gene_var = train_x_full.var(axis=0)
    top_hvg_indices = np.sort(np.argsort(gene_var)[-min(hvg_count, pert_bulk_z.shape[1]) :])
    top_hvg_genes = [str(var_kept.index[i]) for i in top_hvg_indices]

    var_subset = var_kept.iloc[top_hvg_indices][["ensembl_id", "gene_name"]].copy()
    if "mean" in var_kept.columns:
        var_subset["mean"] = var_kept.iloc[top_hvg_indices]["mean"].astype(np.float32)
    var_subset.index.name = "gene_symbol"
    var_subset["is_top_hvg"] = True
    var_subset["train_dev_variance"] = gene_var[top_hvg_indices].astype(np.float32)

    # 6. Save compressed pseudobulk AnnData (< 50 MB) matching Replogle bulk schema
    pert_bulk_hvg = pert_bulk_z[:, top_hvg_indices]
    ctrl_bulk_hvg = ctrl_bulk_z[:, top_hvg_indices]

    pert_obs_ids = [f"{i}_{g}_P1P2_{gene_to_ensg[g]}" for i, g in enumerate(unique_genes)]
    bulk_obs = pd.DataFrame(
        {
            "target": unique_genes + ["non-targeting"] * len(uniq_ctrl_labels),
            "target_gene": unique_genes + ["non-targeting"] * len(uniq_ctrl_labels),
            "n_constructs": [len(gene_to_n_constructs[g]) for g in unique_genes] + [1] * len(uniq_ctrl_labels),
        },
        index=pd.Index(pert_obs_ids + uniq_ctrl_labels, name="obs_id"),
    )
    bulk_var = var_subset.copy()
    bulk_var.index = bulk_var["ensembl_id"].astype(str)
    bulk_var.index.name = "ensembl_id"

    bulk_ad = ad.AnnData(
        X=np.vstack([pert_bulk_hvg, ctrl_bulk_hvg]).astype(np.float32),
        obs=bulk_obs,
        var=bulk_var,
    )
    bulk_ad.uns["dataset_id"] = "hepg2"
    bulk_ad.uns["cell_line"] = "HEPG2"
    bulk_ad.uns["normalization"] = "per_cell_1e4_log1p_control_z"

    bulk_path = DATA_RAW_DIR / bulk_filename
    bulk_ad.write_h5ad(bulk_path, compression="gzip")
    bulk_bytes = bulk_path.stat().st_size
    assert bulk_bytes < 50 * 1024 * 1024, f"{bulk_path} exceeded 50 MB ({bulk_bytes} bytes)!"

    # 7. Save strict 80% / 20% splits
    out_dir = DATA_SPLITS_DIR / "hepg2"
    out_dir.mkdir(parents=True, exist_ok=True)
    train_path = out_dir / "train_dev_80.h5ad"
    blind_path = out_dir / "blind_holdout_20.h5ad"
    manifest_path = out_dir / "split_manifest.json"
    hvg_path = out_dir / "top2000_hvg_genes.json"

    ctrl_obs = pd.DataFrame(
        {
            "target": ["non-targeting"] * len(uniq_ctrl_labels),
            "target_gene": ["non-targeting"] * len(uniq_ctrl_labels),
            "n_constructs": [1] * len(uniq_ctrl_labels),
            "split": ["control"] * len(uniq_ctrl_labels),
        },
        index=pd.Index(uniq_ctrl_labels, name="obs_id"),
    )

    train_obs = pd.DataFrame(
        {
            "target": train_genes,
            "target_gene": train_genes,
            "n_constructs": [len(gene_to_n_constructs[g]) for g in train_genes],
            "split": ["train_dev"] * len(train_genes),
        },
        index=pd.Index(train_genes, name="obs_id"),
    )
    train_ad = ad.AnnData(
        X=np.vstack([pert_bulk_hvg[train_idx], ctrl_bulk_hvg]).astype(np.float32),
        obs=pd.concat([train_obs, ctrl_obs], axis=0),
        var=var_subset.copy(),
    )
    train_ad.uns["dataset_id"] = "hepg2"
    train_ad.uns["split"] = "train_dev_80"
    train_ad.uns["split_seed"] = int(seed)

    blind_obs = pd.DataFrame(
        {
            "target": blind_genes,
            "target_gene": blind_genes,
            "n_constructs": [len(gene_to_n_constructs[g]) for g in blind_genes],
            "split": ["blind_holdout"] * len(blind_genes),
        },
        index=pd.Index(blind_genes, name="obs_id"),
    )
    blind_ad = ad.AnnData(
        X=np.vstack([pert_bulk_hvg[blind_idx], ctrl_bulk_hvg]).astype(np.float32),
        obs=pd.concat([blind_obs, ctrl_obs], axis=0),
        var=var_subset.copy(),
    )
    blind_ad.uns["dataset_id"] = "hepg2"
    blind_ad.uns["split"] = "blind_holdout_20"
    blind_ad.uns["split_seed"] = int(seed)

    train_ad.write_h5ad(train_path, compression="gzip")
    blind_ad.write_h5ad(blind_path, compression="gzip")
    hvg_path.write_text(json.dumps(top_hvg_genes, indent=2), encoding="utf-8")

    manifest = {
        "dataset_id": "hepg2",
        "cell_line": "HEPG2",
        "raw_filename": bulk_filename,
        "raw_source_filename": raw_sc_filename,
        "raw_sha256": _sha256_file(bulk_path),
        "raw_bytes": bulk_bytes,
        "split_seed": int(seed),
        "train_fraction": float(train_fraction),
        "blind_fraction": float(round(1.0 - train_fraction, 4)),
        "hvg_count": len(top_hvg_genes),
        "total_unique_perturbations": len(unique_genes),
        "train_dev_count": len(train_genes),
        "blind_holdout_count": len(blind_genes),
        "control_count": len(uniq_ctrl_labels),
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
    print(
        f"[Btwin:HepG2] Saved {bulk_path} ({bulk_bytes / (1024 * 1024):.2f} MB = {bulk_bytes} bytes) in {time.perf_counter() - t0:.1f}s",
        flush=True,
    )
    print(
        f"[Btwin:HepG2] Split verified: train_dev={len(train_genes)}, blind_holdout={len(blind_genes)}, "
        f"controls={len(uniq_ctrl_labels)}, hvg={len(top_hvg_genes)}, zero_overlap={manifest['zero_overlap_verified']}",
        flush=True,
    )
    return manifest


if __name__ == "__main__":
    prepare_hepg2_bulk_and_splits()

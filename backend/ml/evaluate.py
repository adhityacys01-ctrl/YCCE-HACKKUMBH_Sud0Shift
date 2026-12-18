"""Official cell-eval2 metric computation, DEG extraction, and uncertainty calibration."""

from __future__ import annotations

from typing import Any

import anndata as ad
import numpy as np
import pandas as pd
import polars as pl
from cell_eval2.metrics.de import de_overlap
from cell_eval2.metrics.delta import mae_delta, pearson_delta
from cell_eval2.metrics.delta_degs import pearson_delta_degs
from cell_eval2.metrics.discrimination import discrimination_score
from scipy import stats


def _bh_fdr(pvals: np.ndarray) -> np.ndarray:
    """Vectorized Benjamini-Hochberg FDR adjustment along the last axis."""
    n = pvals.shape[-1]
    order = np.argsort(pvals, axis=-1)
    sorted_p = np.take_along_axis(pvals, order, axis=-1)
    ranks = np.arange(1, n + 1, dtype=np.float64)
    adj = sorted_p * n / ranks
    # Enforce monotonicity from largest to smallest rank
    adj_rev = np.minimum.accumulate(adj[..., ::-1], axis=-1)[..., ::-1]
    adj_clipped = np.clip(adj_rev, 0.0, 1.0)
    out = np.empty_like(adj_clipped)
    np.put_along_axis(out, order, adj_clipped, axis=-1)
    return out


def build_de_table_from_pseudobulk(
    pert_labels: list[str],
    delta_matrix: np.ndarray,
    gene_names: list[str],
    ctrl_std: np.ndarray,
) -> pl.DataFrame:
    """Construct a cell_eval2-compatible DE table (Z-test vs empirical control noise)."""
    safe_std = np.maximum(ctrl_std.astype(np.float64), 1e-4)
    z_scores = delta_matrix.astype(np.float64) / safe_std[None, :]
    p_vals = 2.0 * stats.norm.sf(np.abs(z_scores))
    p_adj = _bh_fdr(p_vals)

    n_perts, n_genes = delta_matrix.shape
    targets = np.repeat(np.asarray(pert_labels, dtype=object), n_genes)
    features = np.tile(np.asarray(gene_names, dtype=object), n_perts)

    return pl.DataFrame(
        {
            "target": targets,
            "feature": features,
            "log2_fold_change": delta_matrix.ravel().astype(np.float64),
            "p_value": p_vals.ravel().astype(np.float64),
            "p_adj": p_adj.ravel().astype(np.float64),
        }
    )


def evaluate_predictions_cell_eval2(
    pert_labels: list[str],
    pred_delta: np.ndarray,
    real_delta: np.ndarray,
    ctrl_mean: np.ndarray,
    ctrl_std: np.ndarray,
    gene_names: list[str],
    epistemic_scores: np.ndarray | None = None,
    include_de: bool = True,
) -> dict[str, Any]:
    """Compute official cell-eval2 metrics (PDS, DES, delta_pearson_degs, MAE, Spearman rho)."""
    # Build precomputed pseudobulk tuples required by cell_eval2 metrics
    # Include control row ("non-targeting") with zero shift relative to ctrl_mean
    all_labels = np.asarray(pert_labels + ["non-targeting"], dtype=object)
    zero_ctrl = np.zeros((1, len(gene_names)), dtype=np.float32)

    pred_bulk = (all_labels, np.vstack([pred_delta.astype(np.float32), zero_ctrl]))
    real_bulk = (all_labels, np.vstack([real_delta.astype(np.float32), zero_ctrl]))
    genes_arr = np.asarray(gene_names, dtype=str)

    # Target-gene exclusion map: only exclude targets that appear in the measured HVG panel
    gene_set = set(gene_names)
    target_gene_map: dict[str, str | None] = {
        lbl: (lbl if lbl in gene_set else None) for lbl in pert_labels
    }

    pds_cos_dict = discrimination_score(
        pred_bulk=pred_bulk,
        real_bulk=real_bulk,
        pert_col="target",
        control="non-targeting",
        distance="cosine",
        rank_denominator="n-1",
        tie_policy="midrank",
        exclude_target_gene=True,
        exclusion_scope="panel",
        control_source="real",
        genes=genes_arr,
        target_gene_map=target_gene_map,
    )
    pds_l1_dict = discrimination_score(
        pred_bulk=pred_bulk,
        real_bulk=real_bulk,
        pert_col="target",
        control="non-targeting",
        distance="l1",
        rank_denominator="n-1",
        tie_policy="midrank",
        exclude_target_gene=True,
        exclusion_scope="panel",
        control_source="real",
        genes=genes_arr,
        target_gene_map=target_gene_map,
    )

    mae_dict = mae_delta(pred_bulk=pred_bulk, real_bulk=real_bulk, control="non-targeting", control_source="real")
    pearson_dict = pearson_delta(
        pred_bulk=pred_bulk, real_bulk=real_bulk, control="non-targeting", control_source="real"
    )

    pds_cos = float(np.nanmean(list(pds_cos_dict.values())))
    pds_l1 = float(np.nanmean(list(pds_l1_dict.values())))
    mae_val = float(np.nanmean(list(mae_dict.values())))
    pearson_val = float(np.nanmean(list(pearson_dict.values())))

    delta_pearson_degs = float("nan")
    des_val = float("nan")
    deg_pearson_vals: list[float] = []

    if include_de:
        de_real = build_de_table_from_pseudobulk(pert_labels, real_delta, gene_names, ctrl_std)
        de_pred = build_de_table_from_pseudobulk(pert_labels, pred_delta, gene_names, ctrl_std)

        deg_pearson_dict = pearson_delta_degs(
            pred_bulk=pred_bulk,
            real_bulk=real_bulk,
            genes=genes_arr,
            de_real=de_real,
            control="non-targeting",
            control_source="real",
            target_gene_map=target_gene_map,
            p_adj_threshold=0.05,
        )
        des_dict = de_overlap(
            de_pred=de_pred,
            de_real=de_real,
            k=None,
            metric="overlap",
            p_adj_threshold=0.05,
            control="non-targeting",
        )
        deg_pearson_vals = [v for v in deg_pearson_dict.values() if np.isfinite(v)]
        delta_pearson_degs = float(np.mean(deg_pearson_vals)) if deg_pearson_vals else float("nan")
        des_val = float(np.nanmean(list(des_dict.values())))

    per_pert_mae = np.abs(pred_delta - real_delta).mean(axis=1)
    spearman_rho = None
    spearman_pval = None
    if epistemic_scores is not None and np.std(epistemic_scores) > 0 and np.std(per_pert_mae) > 0:
        res = stats.spearmanr(epistemic_scores, per_pert_mae)
        spearman_rho = float(res.statistic)
        spearman_pval = float(res.pvalue)

    return {
        "pds": round(pds_cos, 6),
        "pds_cosine": round(pds_cos, 6),
        "pds_l1": round(pds_l1, 6),
        "des": round(des_val, 6) if np.isfinite(des_val) else None,
        "delta_pearson_degs": round(delta_pearson_degs, 6) if np.isfinite(delta_pearson_degs) else None,
        "delta_pearson": round(pearson_val, 6) if np.isfinite(pearson_val) else None,
        "mae": round(mae_val, 6),
        "spearman_rho": round(spearman_rho, 6) if spearman_rho is not None else None,
        "spearman_pvalue": round(spearman_pval, 6) if spearman_pval is not None else None,
        "n_perturbations": len(pert_labels),
        "n_deg_scorable": len(deg_pearson_vals),
    }


def compute_alc_auc(round_scores: list[float]) -> float:
    """Trapezoidal Area Under Learning Curve across rounds 1..R."""
    if not round_scores:
        return 0.0
    if len(round_scores) == 1:
        return float(round_scores[0])
    arr = np.asarray(round_scores, dtype=np.float64)
    return float(np.trapezoid(arr, dx=1.0) / float(len(arr) - 1))

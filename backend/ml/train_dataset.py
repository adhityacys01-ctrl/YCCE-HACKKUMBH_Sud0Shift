"""Generalized MED-01 dataset training, 80/20 splitting, Stage 1 evaluation, and Stage 2 10-round AL benchmark."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any

import anndata as ad
import numpy as np
import torch

from backend.ml.acquisition import select_batch_uncertainty_diversity
from backend.ml.config import (
    ACTIVE_LEARNING_BATCH_SIZE,
    ACTIVE_LEARNING_ROUNDS,
    AL_ENSEMBLE_SIZE,
    ARTIFACTS_DIR,
    CHECKPOINTS_DIR,
    DATA_SPLITS_DIR,
    DATASETS,
    ENSEMBLE_SIZE,
    RANDOM_BASELINE_SEEDS,
    SPLIT_SEED,
)
from backend.ml.evaluate import compute_alc_auc, evaluate_predictions_cell_eval2
from backend.ml.models import (
    ResidualMLPEnsemble,
    fit_predict_ridge_baseline,
    get_compute_device,
    predict_control_baseline,
    predict_perturbation_mean_baseline,
)
from backend.ml.priors import FrozenGenePriors, build_or_load_frozen_priors
from backend.ml.splits import create_dataset_splits


def _build_prior_matrix(
    genes: list[str],
    priors: FrozenGenePriors,
) -> tuple[np.ndarray, float]:
    """Map gene symbols to frozen biological priors + coverage indicator feature."""
    n = len(genes)
    d = priors.prior_dim
    mat = np.zeros((n, d + 1), dtype=np.float32)
    hits = 0
    for i, g in enumerate(genes):
        idx = priors.gene_to_idx.get(g.upper())
        if idx is not None:
            mat[i, :d] = priors.embeddings[idx]
            mat[i, d] = 1.0  # in-prior coverage indicator
            hits += 1
        else:
            mat[i, d] = 0.0
    coverage = hits / max(1, n)
    return mat, coverage


def _extract_split_arrays(h5ad_path: Path) -> tuple[list[str], np.ndarray, np.ndarray, np.ndarray, list[str]]:
    """Load split AnnData -> (pert_genes, delta_y, ctrl_mean, ctrl_std, hvg_gene_names)."""
    adata = ad.read_h5ad(h5ad_path)
    is_ctrl = (adata.obs["target"].astype(str) == "non-targeting").to_numpy()
    x_all = np.asarray(adata.X, dtype=np.float32)

    x_ctrl = x_all[is_ctrl]
    ctrl_mean = x_ctrl.mean(axis=0).astype(np.float32)
    ctrl_std = x_ctrl.std(axis=0).astype(np.float32)

    pert_adata = adata[~is_ctrl]
    pert_genes = pert_adata.obs["target"].astype(str).tolist()
    delta_y = (np.asarray(pert_adata.X, dtype=np.float32) - ctrl_mean[None, :]).astype(np.float32)
    gene_names = [str(g) for g in adata.var_names.tolist()]
    return pert_genes, delta_y, ctrl_mean, ctrl_std, gene_names


def run_dataset_training_and_eval(
    dataset_id: str = "k562",
    force_rebuild_splits: bool = False,
) -> dict[str, Any]:
    if dataset_id not in DATASETS:
        raise ValueError(f"Unknown dataset_id {dataset_id!r}. Available: {list(DATASETS)}")
    spec = DATASETS[dataset_id]

    t0 = time.perf_counter()
    device = get_compute_device(prefer_cuda=True)
    if device.type == "cuda":
        torch.cuda.reset_peak_memory_stats(device)

    print(f"[Btwin:{spec.cell_line}] Device: {device} ({torch.cuda.get_device_name(0) if device.type == 'cuda' else 'CPU'})")

    # 1. Frozen biological priors (STRING v12 + GO Biological Process)
    t_prior = time.perf_counter()
    priors = build_or_load_frozen_priors()
    print(f"[Btwin:{spec.cell_line}] Frozen priors ready: {len(priors.genes)} genes, dim={priors.prior_dim} ({time.perf_counter() - t_prior:.1f}s)")

    # 2. Leakage-free 80% / 20% splits
    manifest = create_dataset_splits(dataset_id=dataset_id, force=force_rebuild_splits)
    print(
        f"[Btwin:{spec.cell_line}] 80/20 split verified: "
        f"train_dev={manifest['train_dev_count']}, blind_holdout={manifest['blind_holdout_count']}, "
        f"controls={manifest['control_count']}, hvg={manifest['hvg_count']}, "
        f"zero_overlap={manifest['zero_overlap_verified']}"
    )

    train_path = DATA_SPLITS_DIR / dataset_id / "train_dev_80.h5ad"
    blind_path = DATA_SPLITS_DIR / dataset_id / "blind_holdout_20.h5ad"

    train_genes, y_train, ctrl_mean, ctrl_std, hvg_names = _extract_split_arrays(train_path)
    blind_genes, y_blind, _, _, _ = _extract_split_arrays(blind_path)

    x_train, train_cov = _build_prior_matrix(train_genes, priors)
    x_blind, blind_cov = _build_prior_matrix(blind_genes, priors)
    print(f"[Btwin:{spec.cell_line}] Prior coverage: train_dev={train_cov:.1%}, blind_holdout={blind_cov:.1%}")

    # 3. Stage 1 — Mandatory Baselines & Residual MLP Deep Ensemble on 80% split -> evaluated on 20% blind
    pred_ctrl = predict_control_baseline(len(blind_genes), y_train.shape[1])
    pred_mean = predict_perturbation_mean_baseline(y_train, len(blind_genes))
    pred_ridge = fit_predict_ridge_baseline(x_train, y_train, x_blind)

    t_train = time.perf_counter()
    ensemble = ResidualMLPEnsemble(
        input_dim=x_train.shape[1],
        output_dim=y_train.shape[1],
        ensemble_size=ENSEMBLE_SIZE,
        hidden_dim=1024,
        num_blocks=3,
        dropout=0.40,
        lr=4e-4,
        weight_decay=8e-2,
        epochs=160,
        batch_size=128,
        base_seed=SPLIT_SEED,
        device=device,
    )
    train_stats = ensemble.fit(x_train, y_train)
    train_time_s = time.perf_counter() - t_train

    pred_ens = ensemble.predict(x_blind)

    ckpt_dir = CHECKPOINTS_DIR / dataset_id
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    ckpt_path = ckpt_dir / "residual_mlp_ensemble_80.pt"
    ensemble.save_checkpoint(ckpt_path)

    stage1_results = {
        "control": evaluate_predictions_cell_eval2(
            blind_genes, pred_ctrl, y_blind, ctrl_mean, ctrl_std, hvg_names
        ),
        "perturbation_mean": evaluate_predictions_cell_eval2(
            blind_genes, pred_mean, y_blind, ctrl_mean, ctrl_std, hvg_names
        ),
        "ridge_linear": evaluate_predictions_cell_eval2(
            blind_genes, pred_ridge, y_blind, ctrl_mean, ctrl_std, hvg_names
        ),
        "btwin_residual_mlp_ensemble": evaluate_predictions_cell_eval2(
            blind_genes,
            pred_ens.mean_delta,
            y_blind,
            ctrl_mean,
            ctrl_std,
            hvg_names,
            epistemic_scores=pred_ens.epistemic_score,
        ),
    }

    print(f"\n=== [{spec.cell_line}] Stage 1 (Trained on 80% train_dev, Evaluated on Separate 20% Blind Holdout) ===")
    for name, metrics in stage1_results.items():
        print(
            f"  {name:28s} | PDS={metrics['pds']:.4f} | PDS_L1={metrics['pds_l1']:.4f} "
            f"| DES={metrics['des']:.4f} | dPearson_DEGs={metrics['delta_pearson_degs']} "
            f"| MAE={metrics['mae']:.4f} | rho={metrics['spearman_rho']}"
        )

    # 4. Stage 2 — 10-Round Active Learning (20 genes/round = 200 budget)
    rng_init = np.random.default_rng(SPLIT_SEED)
    perm_80 = rng_init.permutation(len(train_genes))
    init_size = min(80, max(20, len(train_genes) // 10))
    init_idx = perm_80[:init_size].tolist()
    pool_idx_master = perm_80[init_size:].tolist()

    al_obs_idx = list(init_idx)
    al_pool_idx = list(pool_idx_master)
    al_rounds: list[dict[str, Any]] = []

    al_model = ResidualMLPEnsemble(
        input_dim=x_train.shape[1],
        output_dim=y_train.shape[1],
        ensemble_size=AL_ENSEMBLE_SIZE,
        hidden_dim=256,
        num_blocks=2,
        dropout=0.25,
        lr=1.0e-3,
        weight_decay=4e-2,
        epochs=30,
        batch_size=128,
        base_seed=SPLIT_SEED,
        device=device,
        raw_cos_weight=0.25,
        centered_cos_weight=0.25,
        nce_weight=0.08,
        res_reg_weight=1.0,
        deg_pearson_weight=0.15,
        init_res_scale=1.0,
    )
    al_model.fit(x_train[al_obs_idx], y_train[al_obs_idx])

    for r in range(1, ACTIVE_LEARNING_ROUNDS + 1):
        pool_genes = [train_genes[i] for i in al_pool_idx]
        pool_pred = al_model.predict(x_train[al_pool_idx])
        chosen = select_batch_uncertainty_diversity(
            pool_genes=pool_genes,
            pool_priors=x_train[al_pool_idx],
            observed_priors=x_train[al_obs_idx],
            epistemic_scores=pool_pred.ensemble_disagreement,
            predicted_deltas=pool_pred.mean_delta,
            batch_size=ACTIVE_LEARNING_BATCH_SIZE,
            uncertainty_weight=0.65,
            pool_embeddings=pool_pred.penultimate_features,
        )
        chosen_global = [al_pool_idx[c.pool_index] for c in chosen]
        chosen_set = set(chosen_global)
        al_obs_idx.extend(chosen_global)
        al_pool_idx = [i for i in al_pool_idx if i not in chosen_set]

        al_model.fit(x_train[al_obs_idx], y_train[al_obs_idx], epochs_override=30, warm_start=False)
        blind_pred_r = al_model.predict(x_blind)
        eval_r = evaluate_predictions_cell_eval2(
            blind_genes,
            blind_pred_r.mean_delta,
            y_blind,
            ctrl_mean,
            ctrl_std,
            hvg_names,
            epistemic_scores=blind_pred_r.epistemic_score,
            include_de=(r == ACTIVE_LEARNING_ROUNDS),
        )
        al_rounds.append(
            {
                "round": r,
                "observed_count": len(al_obs_idx),
                "budget_used": r * ACTIVE_LEARNING_BATCH_SIZE,
                "selected_genes": [c.gene_symbol for c in chosen],
                **eval_r,
            }
        )

    # Run Uniform Random Acquisition across 5 fixed seeds
    random_curves_pds: list[list[float]] = []
    random_curves_mae: list[list[float]] = []
    for r_seed in RANDOM_BASELINE_SEEDS:
        rng_r = np.random.default_rng(r_seed)
        r_obs = list(init_idx)
        r_pool = list(pool_idx_master)
        rng_r.shuffle(r_pool)

        rand_model = ResidualMLPEnsemble(
            input_dim=x_train.shape[1],
            output_dim=y_train.shape[1],
            ensemble_size=AL_ENSEMBLE_SIZE,
            hidden_dim=256,
            num_blocks=2,
            dropout=0.25,
            lr=1.0e-3,
            weight_decay=4e-2,
            epochs=30,
            batch_size=128,
            base_seed=r_seed,
            device=device,
            raw_cos_weight=0.25,
            centered_cos_weight=0.25,
            nce_weight=0.08,
            res_reg_weight=1.0,
            deg_pearson_weight=0.15,
            init_res_scale=1.0,
        )

        pds_seq: list[float] = []
        mae_seq: list[float] = []
        for r in range(1, ACTIVE_LEARNING_ROUNDS + 1):
            batch = r_pool[(r - 1) * ACTIVE_LEARNING_BATCH_SIZE : r * ACTIVE_LEARNING_BATCH_SIZE]
            r_obs.extend(batch)
            rand_model.fit(x_train[r_obs], y_train[r_obs], epochs_override=30, warm_start=False)
            b_pred = rand_model.predict(x_blind)
            ev = evaluate_predictions_cell_eval2(
                blind_genes,
                b_pred.mean_delta,
                y_blind,
                ctrl_mean,
                ctrl_std,
                hvg_names,
                include_de=False,
            )
            pds_seq.append(ev["pds"])
            mae_seq.append(ev["mae"])
        random_curves_pds.append(pds_seq)
        random_curves_mae.append(mae_seq)

    btwin_pds_curve = [row["pds"] for row in al_rounds]
    rand_pds_mean_curve = np.mean(random_curves_pds, axis=0).tolist()
    rand_pds_std_curve = np.std(random_curves_pds, axis=0).tolist()

    btwin_alc_auc = compute_alc_auc(btwin_pds_curve)
    random_alc_auc = compute_alc_auc(rand_pds_mean_curve)

    print(f"\n=== [{spec.cell_line}] Stage 2 Active Learning (10 rounds × 20 genes = 200 budget) ===")
    for row, rm, rs in zip(al_rounds, rand_pds_mean_curve, rand_pds_std_curve):
        print(
            f"  Round {row['round']:2d} (budget={row['budget_used']:3d}): "
            f"Btwin PDS={row['pds']:.4f} vs Random={rm:.4f}±{rs:.4f} | MAE={row['mae']:.4f} | rho={row['spearman_rho']}"
        )
    print(f"  ALC-AUC (PDS): Btwin={btwin_alc_auc:.4f} vs Uniform Random (5 seeds)={random_alc_auc:.4f}")

    total_time_s = time.perf_counter() - t0
    summary = {
        "dataset_id": dataset_id,
        "cell_line": spec.cell_line,
        "device": str(device),
        "gpu_name": torch.cuda.get_device_name(0) if device.type == "cuda" else None,
        "train_time_seconds": round(train_time_s, 2),
        "total_pipeline_seconds": round(total_time_s, 2),
        "vram_peak_mb": train_stats["vram_peak_mb"],
        "checkpoint_path": str(ckpt_path),
        "split_manifest": {
            "train_dev_count": manifest["train_dev_count"],
            "blind_holdout_count": manifest["blind_holdout_count"],
            "control_count": manifest["control_count"],
            "hvg_count": manifest["hvg_count"],
            "split_seed": manifest["split_seed"],
            "zero_overlap_verified": manifest["zero_overlap_verified"],
            "train_dev_path": manifest["train_dev_path"],
            "blind_holdout_path": manifest["blind_holdout_path"],
            "raw_sha256": manifest.get("raw_sha256"),
        },
        "stage1_80_20": stage1_results,
        "stage2_active_learning": {
            "rounds": al_rounds,
            "btwin_alc_auc_pds": round(btwin_alc_auc, 6),
            "random_alc_auc_pds": round(random_alc_auc, 6),
            "random_mean_pds_curve": [round(x, 6) for x in rand_pds_mean_curve],
            "random_std_pds_curve": [round(x, 6) for x in rand_pds_std_curve],
            "random_mean_mae_curve": [round(x, 6) for x in np.mean(random_curves_mae, axis=0).tolist()],
            "beats_random_alc_auc": bool(btwin_alc_auc > random_alc_auc),
        },
    }

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    out_json = ARTIFACTS_DIR / f"{dataset_id}_training_eval.json"
    out_json.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"\n[Btwin:{spec.cell_line}] Saved checkpoint -> {ckpt_path}")
    print(f"[Btwin:{spec.cell_line}] Saved evaluation summary -> {out_json} (total {total_time_s:.1f}s)")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Train and evaluate Btwin MED-01 Residual MLP Deep Ensemble.")
    parser.add_argument(
        "--dataset",
        choices=tuple(DATASETS.keys()),
        default="k562",
        help="Dataset identifier to train and evaluate (default: k562).",
    )
    parser.add_argument(
        "--force-splits",
        action="store_true",
        help="Recompute 80/20 splits even if split files already exist.",
    )
    args = parser.parse_args()
    run_dataset_training_and_eval(dataset_id=args.dataset, force_rebuild_splits=args.force_splits)


if __name__ == "__main__":
    main()

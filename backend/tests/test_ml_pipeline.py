"""Leakage-hygiene and artifact verification tests for Btwin MED-01 K562 and RPE1 pipelines."""

from __future__ import annotations

import json

import anndata as ad
import torch

from backend.ml.config import ARTIFACTS_DIR, CHECKPOINTS_DIR, DATA_SPLITS_DIR, ENSEMBLE_SIZE, TOP_HVG_COUNT


def _verify_split(dataset_id: str) -> None:
    split_dir = DATA_SPLITS_DIR / dataset_id
    train_path = split_dir / "train_dev_80.h5ad"
    blind_path = split_dir / "blind_holdout_20.h5ad"
    manifest_path = split_dir / "split_manifest.json"

    assert train_path.exists(), f"{dataset_id}: 80% train_dev split missing"
    assert blind_path.exists(), f"{dataset_id}: 20% separate blind_holdout split missing"
    assert manifest_path.exists(), f"{dataset_id}: split_manifest.json missing"

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest["zero_overlap_verified"] is True
    assert manifest["hvg_count"] == TOP_HVG_COUNT

    train_ad = ad.read_h5ad(train_path)
    blind_ad = ad.read_h5ad(blind_path)

    train_perts = set(train_ad.obs.loc[train_ad.obs["split"] == "train_dev", "target"].astype(str))
    blind_perts = set(blind_ad.obs.loc[blind_ad.obs["split"] == "blind_holdout", "target"].astype(str))

    assert len(train_perts) == manifest["train_dev_count"]
    assert len(blind_perts) == manifest["blind_holdout_count"]
    assert train_perts.isdisjoint(blind_perts), f"{dataset_id}: Leakage between train_dev and blind_holdout!"
    ratio = len(train_perts) / (len(train_perts) + len(blind_perts))
    assert 0.79 <= ratio <= 0.81


def _verify_checkpoint_and_eval(dataset_id: str) -> None:
    ckpt_path = CHECKPOINTS_DIR / dataset_id / "residual_mlp_ensemble_80.pt"
    eval_path = ARTIFACTS_DIR / f"{dataset_id}_training_eval.json"

    assert ckpt_path.exists(), f"{dataset_id}: Trained Ridge+Residual MLP ensemble checkpoint missing"
    assert eval_path.exists(), f"{dataset_id}: Evaluation summary JSON missing"

    ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
    assert ckpt["ensemble_size"] == ENSEMBLE_SIZE
    assert ckpt["output_dim"] == TOP_HVG_COUNT
    assert len(ckpt["state_dicts"]) == ENSEMBLE_SIZE
    assert ckpt.get("W_ridge") is not None, f"{dataset_id}: W_ridge missing from checkpoint"
    assert ckpt.get("b_ridge") is not None, f"{dataset_id}: b_ridge missing from checkpoint"

    summary = json.loads(eval_path.read_text(encoding="utf-8"))
    s1 = summary["stage1_80_20"]
    btwin = s1["btwin_residual_mlp_ensemble"]
    ridge = s1["ridge_linear"]
    assert btwin["pds"] > s1["perturbation_mean"]["pds"]
    assert btwin["pds"] > ridge["pds"]
    assert btwin["des"] > ridge["des"]
    assert btwin["mae"] < ridge["mae"]
    assert btwin["spearman_rho"] is not None and btwin["spearman_rho"] > 0.35
    assert summary["stage2_active_learning"]["beats_random_alc_auc"] is True


def test_k562_80_20_split_is_separate_and_disjoint() -> None:
    _verify_split("k562")


def test_k562_checkpoint_and_eval_summary_exist() -> None:
    _verify_checkpoint_and_eval("k562")


def test_rpe1_80_20_split_is_separate_and_disjoint() -> None:
    _verify_split("rpe1")


def test_rpe1_checkpoint_and_eval_summary_exist() -> None:
    _verify_checkpoint_and_eval("rpe1")


def test_hepg2_80_20_split_is_separate_and_disjoint() -> None:
    _verify_split("hepg2")


def test_hepg2_checkpoint_and_eval_summary_exist() -> None:
    _verify_checkpoint_and_eval("hepg2")


if __name__ == "__main__":
    test_k562_80_20_split_is_separate_and_disjoint()
    test_k562_checkpoint_and_eval_summary_exist()
    test_rpe1_80_20_split_is_separate_and_disjoint()
    test_rpe1_checkpoint_and_eval_summary_exist()
    test_hepg2_80_20_split_is_separate_and_disjoint()
    test_hepg2_checkpoint_and_eval_summary_exist()
    print("ALL ML PIPELINE SPLIT & ARTIFACT TESTS PASSED (k562 + rpe1 + hepg2)")

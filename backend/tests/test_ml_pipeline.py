"""Leakage-hygiene and artifact verification tests for Btwin MED-01 K562 pipeline."""

from __future__ import annotations

import json
from pathlib import Path

import anndata as ad
import torch

from backend.ml.config import ARTIFACTS_DIR, CHECKPOINTS_DIR, DATA_SPLITS_DIR, TOP_HVG_COUNT


def test_k562_80_20_split_is_separate_and_disjoint() -> None:
    split_dir = DATA_SPLITS_DIR / "k562"
    train_path = split_dir / "train_dev_80.h5ad"
    blind_path = split_dir / "blind_holdout_20.h5ad"
    manifest_path = split_dir / "split_manifest.json"

    assert train_path.exists(), "80% train_dev split missing"
    assert blind_path.exists(), "20% separate blind_holdout split missing"
    assert manifest_path.exists(), "split_manifest.json missing"

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest["zero_overlap_verified"] is True
    assert manifest["hvg_count"] == TOP_HVG_COUNT

    train_ad = ad.read_h5ad(train_path)
    blind_ad = ad.read_h5ad(blind_path)

    train_perts = set(train_ad.obs.loc[train_ad.obs["split"] == "train_dev", "target"].astype(str))
    blind_perts = set(blind_ad.obs.loc[blind_ad.obs["split"] == "blind_holdout", "target"].astype(str))

    assert len(train_perts) == manifest["train_dev_count"]
    assert len(blind_perts) == manifest["blind_holdout_count"]
    assert train_perts.isdisjoint(blind_perts), "Leakage: train_dev and blind_holdout share perturbations!"
    ratio = len(train_perts) / (len(train_perts) + len(blind_perts))
    assert 0.79 <= ratio <= 0.81


def test_k562_checkpoint_and_eval_summary_exist() -> None:
    ckpt_path = CHECKPOINTS_DIR / "k562" / "residual_mlp_ensemble_80.pt"
    eval_path = ARTIFACTS_DIR / "k562_training_eval.json"

    assert ckpt_path.exists(), "Trained Residual MLP ensemble checkpoint missing"
    assert eval_path.exists(), "Evaluation summary JSON missing"

    ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
    assert ckpt["ensemble_size"] == 5
    assert ckpt["output_dim"] == TOP_HVG_COUNT
    assert len(ckpt["state_dicts"]) == 5

    summary = json.loads(eval_path.read_text(encoding="utf-8"))
    s1 = summary["stage1_80_20"]
    assert s1["btwin_residual_mlp_ensemble"]["pds"] > s1["perturbation_mean"]["pds"]
    assert summary["stage2_active_learning"]["beats_random_alc_auc"] is True

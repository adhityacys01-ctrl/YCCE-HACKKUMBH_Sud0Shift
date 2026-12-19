"""Backward-compatible K562 entrypoint delegating to generalized dataset trainer."""

from __future__ import annotations

from typing import Any

from backend.ml.train_dataset import (
    _build_prior_matrix,
    _extract_split_arrays,
    run_dataset_training_and_eval,
)

__all__ = [
    "_build_prior_matrix",
    "_extract_split_arrays",
    "run_k562_training_and_eval",
]


def run_k562_training_and_eval(force_rebuild_splits: bool = False) -> dict[str, Any]:
    return run_dataset_training_and_eval(dataset_id="k562", force_rebuild_splits=force_rebuild_splits)


if __name__ == "__main__":
    run_k562_training_and_eval()

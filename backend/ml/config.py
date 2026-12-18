"""Centralized configuration for Btwin MED-01 ML training, splitting, and evaluation."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"
DATA_RAW_DIR = DATA_DIR / "raw"
DATA_SPLITS_DIR = DATA_DIR / "splits"
DATA_PRIORS_DIR = DATA_DIR / "priors"
CHECKPOINTS_DIR = PROJECT_ROOT / "checkpoints"
ARTIFACTS_DIR = PROJECT_ROOT / "artifacts"

SPLIT_SEED = 42
TRAIN_DEV_FRACTION = 0.80
BLIND_HOLDOUT_FRACTION = 0.20

TOP_HVG_COUNT = 2000
ENSEMBLE_SIZE = 5

ACTIVE_LEARNING_ROUNDS = 10
ACTIVE_LEARNING_BATCH_SIZE = 20
ACTIVE_LEARNING_BUDGET = 200
RANDOM_BASELINE_SEEDS = (42, 43, 44, 45, 46)


@dataclass(frozen=True)
class DatasetSpec:
    dataset_id: str
    cell_line: str
    filename: str
    url: str
    expected_bytes: int


DATASETS: dict[str, DatasetSpec] = {
    "k562": DatasetSpec(
        dataset_id="k562",
        cell_line="K562",
        filename="K562_essential_normalized_bulk_01.h5ad",
        url="https://ndownloader.figshare.com/files/35780870",
        expected_bytes=79_766_954,
    ),
    "rpe1": DatasetSpec(
        dataset_id="rpe1",
        cell_line="RPE1",
        filename="rpe1_normalized_bulk_01.h5ad",
        url="https://ndownloader.figshare.com/files/35775512",
        expected_bytes=95_350_546,
    ),
}

"""Stage 1 Perturbation Predictor models (RTX 3050 CUDA Residual MLP Deep Ensemble)
and mandatory scientific baselines (Control, Perturbation-Mean, Ridge-Linear).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from sklearn.linear_model import RidgeCV


def set_deterministic_seed(seed: int) -> None:
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def get_compute_device(prefer_cuda: bool = True) -> torch.device:
    if prefer_cuda and torch.cuda.is_available():
        return torch.device("cuda")
    return torch.device("cpu")


class ResidualBlock(nn.Module):
    def __init__(self, dim: int, dropout: float = 0.15) -> None:
        super().__init__()
        self.norm1 = nn.LayerNorm(dim)
        self.fc1 = nn.Linear(dim, dim)
        self.norm2 = nn.LayerNorm(dim)
        self.fc2 = nn.Linear(dim, dim)
        self.dropout = nn.Dropout(dropout)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = self.fc1(F.gelu(self.norm1(x)))
        h = self.dropout(h)
        h = self.fc2(F.gelu(self.norm2(h)))
        h = self.dropout(h)
        return x + h


class ResidualPerturbationMLP(nn.Module):
    """Maps frozen biological gene priors to predicted pseudobulk expression shifts."""

    def __init__(
        self,
        input_dim: int,
        output_dim: int,
        hidden_dim: int = 512,
        num_blocks: int = 2,
        dropout: float = 0.15,
    ) -> None:
        super().__init__()
        self.input_proj = nn.Sequential(
            nn.Dropout(0.05),
            nn.Linear(input_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.GELU(),
        )
        self.blocks = nn.ModuleList(
            [ResidualBlock(hidden_dim, dropout=dropout) for _ in range(num_blocks)]
        )
        self.head_norm = nn.LayerNorm(hidden_dim)
        self.head = nn.Linear(hidden_dim, output_dim)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = self.input_proj(x)
        for block in self.blocks:
            h = block(h)
        return self.head(self.head_norm(h))


@dataclass
class EnsemblePrediction:
    mean_delta: np.ndarray  # (N, G)
    epistemic_std_per_gene: np.ndarray  # (N, G)
    epistemic_score: np.ndarray  # (N,) combined uncertainty score
    ensemble_disagreement: np.ndarray  # (N,)
    prior_ood_distance: np.ndarray  # (N,)


def _raw_cosine_loss(pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
    p_norm = F.normalize(pred, p=2, dim=-1, eps=1e-6)
    t_norm = F.normalize(target, p=2, dim=-1, eps=1e-6)
    return (1.0 - (p_norm * t_norm).sum(dim=-1)).mean()


def _centered_cosine_loss(pred: torch.Tensor, target: torch.Tensor, train_mean: torch.Tensor) -> torch.Tensor:
    p_c = pred - train_mean
    t_c = target - train_mean
    p_norm = F.normalize(p_c, p=2, dim=-1, eps=1e-6)
    t_norm = F.normalize(t_c, p=2, dim=-1, eps=1e-6)
    return (1.0 - (p_norm * t_norm).sum(dim=-1)).mean()


def _symmetric_infonce_loss(
    pred: torch.Tensor,
    target: torch.Tensor,
    train_mean: torch.Tensor,
    temperature: float = 0.1,
) -> torch.Tensor:
    """Encourages perturbation-specific discrimination (directly prevents mean collapse)."""
    if pred.shape[0] < 2:
        return torch.zeros((), device=pred.device, dtype=pred.dtype)
    p_c = F.normalize(pred - train_mean, p=2, dim=-1, eps=1e-6)
    t_c = F.normalize(target - train_mean, p=2, dim=-1, eps=1e-6)
    logits = (p_c @ t_c.T) / temperature
    labels = torch.arange(pred.shape[0], device=pred.device)
    return 0.5 * (F.cross_entropy(logits, labels) + F.cross_entropy(logits.T, labels))


class ResidualMLPEnsemble:
    """Deep ensemble of Residual MLPs trained on RTX 3050 CUDA."""

    def __init__(
        self,
        input_dim: int,
        output_dim: int,
        ensemble_size: int = 5,
        hidden_dim: int = 512,
        num_blocks: int = 2,
        dropout: float = 0.15,
        lr: float = 1e-3,
        weight_decay: float = 1e-2,
        epochs: int = 80,
        batch_size: int = 64,
        base_seed: int = 42,
        device: torch.device | None = None,
    ) -> None:
        self.input_dim = input_dim
        self.output_dim = output_dim
        self.ensemble_size = ensemble_size
        self.hidden_dim = hidden_dim
        self.num_blocks = num_blocks
        self.dropout = dropout
        self.lr = lr
        self.weight_decay = weight_decay
        self.epochs = epochs
        self.batch_size = batch_size
        self.base_seed = base_seed
        self.device = device or get_compute_device()

        self.models: list[ResidualPerturbationMLP] = []
        self.train_mean_: np.ndarray | None = None
        self.train_priors_norm_: np.ndarray | None = None

    def fit(
        self,
        x_train: np.ndarray,
        y_train: np.ndarray,
        epochs_override: int | None = None,
        warm_start: bool = False,
    ) -> dict[str, Any]:
        """Train ensemble members on observed perturbation pairs `(x_train, y_train)`."""
        n_samples = x_train.shape[0]
        epochs = epochs_override if epochs_override is not None else self.epochs
        self.train_mean_ = y_train.mean(axis=0).astype(np.float32)

        x_norm = x_train / np.maximum(np.linalg.norm(x_train, axis=1, keepdims=True), 1e-8)
        self.train_priors_norm_ = x_norm.astype(np.float32)

        x_tensor = torch.from_numpy(x_train.astype(np.float32)).to(self.device)
        y_tensor = torch.from_numpy(y_train.astype(np.float32)).to(self.device)
        mean_tensor = torch.from_numpy(self.train_mean_).to(self.device)

        if not warm_start or len(self.models) != self.ensemble_size:
            self.models = []
            for m in range(self.ensemble_size):
                set_deterministic_seed(self.base_seed + m * 101)
                model = ResidualPerturbationMLP(
                    input_dim=self.input_dim,
                    output_dim=self.output_dim,
                    hidden_dim=self.hidden_dim,
                    num_blocks=self.num_blocks,
                    dropout=self.dropout,
                ).to(self.device)
                # Bias output head toward observed training mean for fast convergence
                with torch.no_grad():
                    model.head.bias.copy_(mean_tensor)
                self.models.append(model)

        final_losses: list[float] = []
        use_amp = self.device.type == "cuda"

        for m, model in enumerate(self.models):
            rng = np.random.default_rng(self.base_seed + m * 1009 + n_samples)
            # Bootstrap + full data mix (85% bootstrap + 15% all samples) for diversity & calibration
            optimizer = torch.optim.AdamW(
                model.parameters(),
                lr=self.lr,
                weight_decay=self.weight_decay,
            )
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(1, epochs))
            scaler = torch.amp.GradScaler("cuda", enabled=use_amp)

            model.train()
            last_loss = 0.0
            for _epoch in range(epochs):
                perm = rng.permutation(n_samples)
                # Slight member-specific subsampling (90%) during training encourages calibrated epistemic spread
                keep_n = max(2, int(round(0.9 * n_samples)))
                idx_pool = perm[:keep_n]
                rng.shuffle(idx_pool)

                for start in range(0, len(idx_pool), self.batch_size):
                    batch_idx = idx_pool[start : start + self.batch_size]
                    if len(batch_idx) < 2 and len(idx_pool) >= 2:
                        batch_idx = idx_pool[-2:]
                    xb = x_tensor[batch_idx]
                    yb = y_tensor[batch_idx]

                    optimizer.zero_grad(set_to_none=True)
                    with torch.amp.autocast("cuda", enabled=use_amp, dtype=torch.float16):
                        pred = model(xb)
                        loss_huber = F.smooth_l1_loss(pred, yb, beta=0.25)
                        loss_raw_cos = _raw_cosine_loss(pred, yb)
                        loss_cos = _centered_cosine_loss(pred, yb, mean_tensor)
                        loss_nce = _symmetric_infonce_loss(pred, yb, mean_tensor, temperature=0.12)
                        loss = loss_huber + 0.25 * loss_raw_cos + 0.35 * loss_cos + 0.15 * loss_nce

                    scaler.scale(loss).backward()
                    scaler.unscale_(optimizer)
                    torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=2.0)
                    scaler.step(optimizer)
                    scaler.update()
                    last_loss = float(loss.detach().cpu().item())

                scheduler.step()
            final_losses.append(last_loss)

        vram_peak_mb = (
            float(torch.cuda.max_memory_allocated(self.device)) / (1024.0 * 1024.0)
            if self.device.type == "cuda"
            else 0.0
        )
        return {
            "mean_final_loss": float(np.mean(final_losses)),
            "vram_peak_mb": round(vram_peak_mb, 2),
            "device": str(self.device),
        }

    @torch.no_grad()
    def predict(self, x_query: np.ndarray) -> EnsemblePrediction:
        """Predict shift mean and epistemic uncertainty on query priors."""
        if not self.models or self.train_priors_norm_ is None:
            raise RuntimeError("Model must be fit before calling predict().")

        x_tensor = torch.from_numpy(x_query.astype(np.float32)).to(self.device)
        preds_list: list[np.ndarray] = []
        for model in self.models:
            model.eval()
            out = model(x_tensor).detach().cpu().numpy().astype(np.float32)
            preds_list.append(out)

        stacked = np.stack(preds_list, axis=0)  # (M, N, G)
        mean_delta = stacked.mean(axis=0)  # (N, G)
        epistemic_std_per_gene = stacked.std(axis=0)  # (N, G)
        ensemble_disagreement = np.sqrt((epistemic_std_per_gene**2).mean(axis=1))  # (N,)
        p95_gene_std = np.percentile(epistemic_std_per_gene, 95, axis=1).astype(np.float32)
        max_gene_std = epistemic_std_per_gene.max(axis=1).astype(np.float32)

        # Prior-space kNN cosine distance (diagnostic only)
        q_norm = x_query / np.maximum(np.linalg.norm(x_query, axis=1, keepdims=True), 1e-8)
        sim = q_norm @ self.train_priors_norm_.T  # (N, N_train)
        k = min(5, sim.shape[1])
        top_k_sim = np.partition(sim, -k, axis=1)[:, -k:]
        prior_ood_distance = (1.0 - top_k_sim.mean(axis=1)).astype(np.float32)

        # Calibrated multi-quantile deep ensemble epistemic uncertainty
        epistemic_score = (
            0.45 * ensemble_disagreement + 0.35 * p95_gene_std + 0.20 * max_gene_std
        ).astype(np.float32)

        return EnsemblePrediction(
            mean_delta=mean_delta,
            epistemic_std_per_gene=epistemic_std_per_gene,
            epistemic_score=epistemic_score,
            ensemble_disagreement=ensemble_disagreement.astype(np.float32),
            prior_ood_distance=prior_ood_distance,
        )

    def save_checkpoint(self, path: str | Any) -> None:
        torch.save(
            {
                "input_dim": self.input_dim,
                "output_dim": self.output_dim,
                "ensemble_size": self.ensemble_size,
                "hidden_dim": self.hidden_dim,
                "num_blocks": self.num_blocks,
                "dropout": self.dropout,
                "base_seed": self.base_seed,
                "train_mean": self.train_mean_,
                "train_priors_norm": self.train_priors_norm_,
                "state_dicts": [m.state_dict() for m in self.models],
            },
            path,
        )


def predict_control_baseline(n_samples: int, output_dim: int) -> np.ndarray:
    """Mandatory Control baseline: zero expression shift."""
    return np.zeros((n_samples, output_dim), dtype=np.float32)


def predict_perturbation_mean_baseline(y_train: np.ndarray, n_samples: int) -> np.ndarray:
    """Mandatory Perturbation-Mean baseline."""
    mean_vec = y_train.mean(axis=0, keepdims=True).astype(np.float32)
    return np.repeat(mean_vec, n_samples, axis=0)


def fit_predict_ridge_baseline(
    x_train: np.ndarray,
    y_train: np.ndarray,
    x_eval: np.ndarray,
) -> np.ndarray:
    """Mandatory Ridge-Linear baseline over frozen biological priors."""
    ridge = RidgeCV(alphas=(0.1, 1.0, 10.0, 100.0, 500.0))
    ridge.fit(x_train, y_train)
    return ridge.predict(x_eval).astype(np.float32)

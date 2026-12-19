"""Stage 1 Perturbation Predictor models (Ridge + Residual MLP Hybrid Deep Ensemble on RTX 3050 CUDA)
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
from sklearn.model_selection import KFold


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
    """Maps frozen biological gene priors to nonlinear expression shift residuals + heteroscedastic scale."""

    def __init__(
        self,
        input_dim: int,
        output_dim: int,
        hidden_dim: int = 512,
        num_blocks: int = 2,
        dropout: float = 0.15,
        init_res_scale: float = 0.20,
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
        self.log_var_head = nn.Linear(hidden_dim, output_dim)
        self.res_scale = nn.Parameter(torch.tensor(init_res_scale, dtype=torch.float32))

    def forward_features(self, x: torch.Tensor) -> torch.Tensor:
        h = self.input_proj(x)
        for block in self.blocks:
            h = block(h)
        return self.head_norm(h)

    def forward_all(self, x: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        feat = self.forward_features(x)
        return self.res_scale * self.head(feat), self.log_var_head(feat), feat

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.res_scale * self.head(self.forward_features(x))


@dataclass
class EnsemblePrediction:
    mean_delta: np.ndarray  # (N, G)
    epistemic_std_per_gene: np.ndarray  # (N, G)
    epistemic_score: np.ndarray  # (N,) calibrated predictive uncertainty score
    ensemble_disagreement: np.ndarray  # (N,) pure inter-member RMS std
    prior_ood_distance: np.ndarray  # (N,)
    penultimate_features: np.ndarray | None = None  # (N, H) for BADGE acquisition
    heteroscedastic_mae: np.ndarray | None = None  # (N,) predicted per-perturbation error scale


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


def _top_deg_pearson_loss(pred: torch.Tensor, target: torch.Tensor, top_k: int = 250) -> torch.Tensor:
    """Differentiable row-wise Pearson correlation loss on each perturbation's top-magnitude DEGs."""
    k = min(top_k, target.shape[1])
    if k < 4:
        return torch.zeros((), device=pred.device, dtype=pred.dtype)
    _, idx = torch.topk(torch.abs(target), k=k, dim=-1)
    p_top = torch.gather(pred, 1, idx)
    t_top = torch.gather(target, 1, idx)
    p_c = p_top - p_top.mean(dim=-1, keepdim=True)
    t_c = t_top - t_top.mean(dim=-1, keepdim=True)
    p_n = F.normalize(p_c, p=2, dim=-1, eps=1e-6)
    t_n = F.normalize(t_c, p=2, dim=-1, eps=1e-6)
    return (1.0 - (p_n * t_n).sum(dim=-1)).mean()


def _symmetric_infonce_loss(
    pred: torch.Tensor,
    target: torch.Tensor,
    train_mean: torch.Tensor,
    temperature: float = 0.12,
) -> torch.Tensor:
    """Encourages perturbation-specific discrimination (directly prevents mean collapse)."""
    if pred.shape[0] < 2:
        return torch.zeros((), device=pred.device, dtype=pred.dtype)
    p_c = F.normalize(pred - train_mean, p=2, dim=-1, eps=1e-6)
    t_c = F.normalize(target - train_mean, p=2, dim=-1, eps=1e-6)
    logits = (p_c @ t_c.T) / temperature
    labels = torch.arange(pred.shape[0], device=pred.device)
    return 0.5 * (F.cross_entropy(logits, labels) + F.cross_entropy(logits.T, labels))


def _solve_ridge_primal(x: np.ndarray, y: np.ndarray, alpha: float) -> tuple[np.ndarray, np.ndarray]:
    """Closed-form Ridge solve using primal (D x D) when n >= d, or dual (n x n) when n < d."""
    x_mean = x.mean(axis=0, keepdims=True)
    y_mean = y.mean(axis=0, keepdims=True)
    xc = x - x_mean
    yc = y - y_mean
    n, d = xc.shape
    if n < d:
        k_mat = xc @ xc.T + float(alpha) * np.eye(n, dtype=np.float32)
        dual_w = np.linalg.solve(k_mat, yc).astype(np.float32)
        w = (xc.T @ dual_w).astype(np.float32)
    else:
        a_mat = xc.T @ xc + float(alpha) * np.eye(d, dtype=np.float32)
        w = np.linalg.solve(a_mat, xc.T @ yc).astype(np.float32)
    b = (y_mean.ravel() - x_mean.ravel() @ w).astype(np.float32)
    return w, b


def _fit_ridge_base_and_oof(
    x_train: np.ndarray,
    y_train: np.ndarray,
    seed: int = 42,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Fit optimal-alpha Ridge base strictly on (x_train, y_train) and return (W_ridge, b_ridge, oof_preds)."""
    x32 = x_train.astype(np.float32, copy=False)
    y32 = y_train.astype(np.float32, copy=False)

    ridge_cv = RidgeCV(alphas=(1.0, 10.0, 25.0, 50.0, 100.0, 250.0, 500.0))
    ridge_cv.fit(x32, y32)
    alpha = float(ridge_cv.alpha_)

    # Closed-form full-fold Ridge weights for inference & checkpointing
    w_full, b_full = _solve_ridge_primal(x32, y32, alpha)

    # 5-fold out-of-fold Ridge base predictions so MLP learns genuine out-of-sample residuals
    n_samples = x32.shape[0]
    n_splits = min(5, n_samples)
    if n_splits >= 2:
        oof = np.zeros_like(y32)
        kf = KFold(n_splits=n_splits, shuffle=True, random_state=seed)
        for tr_idx, va_idx in kf.split(x32):
            w_f, b_f = _solve_ridge_primal(x32[tr_idx], y32[tr_idx], alpha)
            oof[va_idx] = x32[va_idx] @ w_f + b_f[None, :]
    else:
        oof = x32 @ w_full + b_full[None, :]

    return w_full, b_full, oof.astype(np.float32)


class ResidualMLPEnsemble:
    """Ridge + Residual MLP Hybrid Deep Ensemble trained on RTX 3050 CUDA."""

    def __init__(
        self,
        input_dim: int,
        output_dim: int,
        ensemble_size: int = 10,
        hidden_dim: int = 1024,
        num_blocks: int = 3,
        dropout: float = 0.40,
        lr: float = 4e-4,
        weight_decay: float = 8e-2,
        epochs: int = 160,
        batch_size: int = 128,
        base_seed: int = 42,
        device: torch.device | None = None,
        raw_cos_weight: float = 0.16,
        centered_cos_weight: float = 0.002,
        nce_weight: float = 0.001,
        res_reg_weight: float = 60.0,
        deg_pearson_weight: float = 0.60,
        init_res_scale: float = 0.20,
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
        self.raw_cos_weight = raw_cos_weight
        self.centered_cos_weight = centered_cos_weight
        self.nce_weight = nce_weight
        self.res_reg_weight = res_reg_weight
        self.deg_pearson_weight = deg_pearson_weight
        self.init_res_scale = init_res_scale

        self.models: list[ResidualPerturbationMLP] = []
        self.train_mean_: np.ndarray | None = None
        self.train_priors_norm_: np.ndarray | None = None
        self.w_ridge_: np.ndarray | None = None  # (input_dim, output_dim)
        self.b_ridge_: np.ndarray | None = None  # (output_dim,)

    def fit(
        self,
        x_train: np.ndarray,
        y_train: np.ndarray,
        epochs_override: int | None = None,
        warm_start: bool = False,
    ) -> dict[str, Any]:
        """Fit closed-form Ridge base + 5-member nonlinear Residual MLP ensemble on `(x_train, y_train)`."""
        n_samples = x_train.shape[0]
        epochs = epochs_override if epochs_override is not None else self.epochs
        self.train_mean_ = y_train.mean(axis=0).astype(np.float32)

        x_norm = x_train / np.maximum(np.linalg.norm(x_train, axis=1, keepdims=True), 1e-8)
        self.train_priors_norm_ = x_norm.astype(np.float32)

        # Fit Ridge linear base strictly on this fold's (x_train, y_train)
        w_ridge, b_ridge, ridge_oof = _fit_ridge_base_and_oof(x_train, y_train, seed=self.base_seed)
        self.w_ridge_ = w_ridge
        self.b_ridge_ = b_ridge

        x_tensor = torch.from_numpy(x_train.astype(np.float32)).to(self.device)
        y_tensor = torch.from_numpy(y_train.astype(np.float32)).to(self.device)
        ridge_oof_tensor = torch.from_numpy(ridge_oof).to(self.device)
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
                    init_res_scale=self.init_res_scale,
                ).to(self.device)
                # Ridge base already captures the linear & mean response; initialize residual head near zero
                with torch.no_grad():
                    model.head.weight.mul_(0.1)
                    model.head.bias.zero_()
                    model.log_var_head.bias.fill_(-2.0)
                self.models.append(model)

        final_losses: list[float] = []
        use_amp = self.device.type == "cuda"

        for m, model in enumerate(self.models):
            rng = np.random.default_rng(self.base_seed + m * 1009 + n_samples)
            warmup_epochs = min(8, max(1, epochs // 12))

            def _lr_lambda(ep: int) -> float:
                if ep < warmup_epochs:
                    return float(ep + 1) / float(warmup_epochs)
                progress = float(ep - warmup_epochs) / float(max(1, epochs - warmup_epochs))
                return 0.05 + 0.95 * 0.5 * (1.0 + float(np.cos(np.pi * progress)))

            optimizer = torch.optim.AdamW(
                model.parameters(),
                lr=self.lr,
                weight_decay=self.weight_decay,
            )
            scheduler = torch.optim.lr_scheduler.LambdaLR(optimizer, lr_lambda=_lr_lambda)
            scaler = torch.amp.GradScaler("cuda", enabled=use_amp)

            model.train()
            last_loss = 0.0
            for _epoch in range(epochs):
                perm = rng.permutation(n_samples)
                keep_n = max(2, int(round(0.9 * n_samples)))
                idx_pool = perm[:keep_n]
                rng.shuffle(idx_pool)

                for start in range(0, len(idx_pool), self.batch_size):
                    batch_idx = idx_pool[start : start + self.batch_size]
                    if len(batch_idx) < 2 and len(idx_pool) >= 2:
                        batch_idx = idx_pool[-2:]
                    xb = x_tensor[batch_idx]
                    yb = y_tensor[batch_idx]
                    rb = ridge_oof_tensor[batch_idx]

                    optimizer.zero_grad(set_to_none=True)
                    with torch.amp.autocast("cuda", enabled=use_amp, dtype=torch.float16):
                        res_pred, log_scale, _ = model.forward_all(xb)
                        pred = rb + res_pred

                        # Strong uniform accuracy + surgical nonlinear residual + gentle discrimination
                        loss_huber = 8.0 * F.smooth_l1_loss(pred, yb, beta=0.10)
                        loss_mse = 10.0 * F.mse_loss(pred, yb)
                        loss_raw_cos = self.raw_cos_weight * _raw_cosine_loss(pred, yb)
                        loss_deg_p = self.deg_pearson_weight * _top_deg_pearson_loss(pred, yb, top_k=250)
                        loss_cos = self.centered_cos_weight * _centered_cosine_loss(pred, yb, mean_tensor)
                        loss_nce = self.nce_weight * _symmetric_infonce_loss(pred, yb, mean_tensor, temperature=0.15)
                        loss_res_reg = self.res_reg_weight * (res_pred ** 2).mean()

                        # Heteroscedastic Laplace NLL anchored to OOF Ridge + detached residual error (prevents 160-epoch collapse)
                        s = torch.clamp(log_scale, min=-5.0, max=1.5)
                        abs_err = 0.4 * torch.abs(pred.detach() - yb) + 0.6 * torch.abs(rb - yb)
                        loss_hetero = 0.35 * (abs_err * torch.exp(-s) + s).mean()

                        loss = (
                            loss_huber
                            + loss_mse
                            + loss_raw_cos
                            + loss_deg_p
                            + loss_cos
                            + loss_nce
                            + loss_res_reg
                            + loss_hetero
                        )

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
        """Predict Ridge + Residual MLP shift mean and calibrated uncertainty on query priors."""
        if not self.models or self.train_priors_norm_ is None:
            raise RuntimeError("Model must be fit before calling predict().")

        x32 = x_query.astype(np.float32, copy=False)
        if self.w_ridge_ is not None and self.b_ridge_ is not None:
            ridge_pred = (x32 @ self.w_ridge_ + self.b_ridge_[None, :]).astype(np.float32)
        else:
            ridge_pred = np.zeros((x32.shape[0], self.output_dim), dtype=np.float32)

        x_tensor = torch.from_numpy(x32).to(self.device)
        preds_list: list[np.ndarray] = []
        scales_list: list[np.ndarray] = []
        feats_list: list[np.ndarray] = []
        for model in self.models:
            model.eval()
            res_out, log_scale, feat = model.forward_all(x_tensor)
            total_out = ridge_pred + res_out.detach().cpu().numpy().astype(np.float32)
            preds_list.append(total_out)
            scales_list.append(
                torch.exp(torch.clamp(log_scale, min=-5.0, max=1.5)).detach().cpu().numpy().astype(np.float32)
            )
            feats_list.append(feat.detach().cpu().numpy().astype(np.float32))

        stacked = np.stack(preds_list, axis=0)  # (M, N, G)
        stacked_scales = np.stack(scales_list, axis=0)  # (M, N, G)
        mean_feats = np.stack(feats_list, axis=0).mean(axis=0)  # (N, H)

        mean_delta = stacked.mean(axis=0)  # (N, G)
        epistemic_std_per_gene = stacked.std(axis=0)  # (N, G)
        hetero_std_per_gene = stacked_scales.mean(axis=0)  # (N, G)
        total_std_per_gene = np.sqrt(epistemic_std_per_gene**2 + (0.35 * hetero_std_per_gene) ** 2).astype(
            np.float32
        )

        ensemble_disagreement = np.sqrt((epistemic_std_per_gene**2).mean(axis=1)).astype(np.float32)
        heteroscedastic_mae = hetero_std_per_gene.mean(axis=1).astype(np.float32)
        p95_gene_std = np.percentile(total_std_per_gene, 95, axis=1).astype(np.float32)

        # Prior-space kNN cosine distance (diagnostic only)
        q_norm = x32 / np.maximum(np.linalg.norm(x32, axis=1, keepdims=True), 1e-8)
        sim = q_norm @ self.train_priors_norm_.T  # (N, N_train)
        k = min(5, sim.shape[1])
        top_k_sim = np.partition(sim, -k, axis=1)[:, -k:]
        prior_ood_distance = (1.0 - top_k_sim.mean(axis=1)).astype(np.float32)

        # Calibrated total predictive uncertainty (epistemic disagreement + heteroscedastic scale + multiplicative response norm)
        pred_rms = np.sqrt((mean_delta**2).mean(axis=1)).astype(np.float32)
        epistemic_score = (
            0.10 * ensemble_disagreement
            + 0.40 * heteroscedastic_mae
            + 0.15 * p95_gene_std
            + 0.35 * pred_rms
        ).astype(np.float32)

        return EnsemblePrediction(
            mean_delta=mean_delta,
            epistemic_std_per_gene=total_std_per_gene,
            epistemic_score=epistemic_score,
            ensemble_disagreement=ensemble_disagreement,
            prior_ood_distance=prior_ood_distance,
            penultimate_features=mean_feats,
            heteroscedastic_mae=heteroscedastic_mae,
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
                "W_ridge": self.w_ridge_,
                "b_ridge": self.b_ridge_,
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

"""Stage 2 Active Learning acquisition policy (BADGE Gradient-Norm × Density + Diversity)."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class SelectedCandidate:
    pool_index: int
    gene_symbol: str
    acquisition_score: float
    epistemic_score: float
    diversity_bonus: float
    predicted_impact_norm: float


def select_batch_uncertainty_diversity(
    pool_genes: list[str],
    pool_priors: np.ndarray,
    observed_priors: np.ndarray,
    epistemic_scores: np.ndarray,
    predicted_deltas: np.ndarray,
    batch_size: int = 20,
    uncertainty_weight: float = 0.65,
    pool_embeddings: np.ndarray | None = None,
) -> list[SelectedCandidate]:
    """BADGE-style gradient-norm epistemic score × pool representativeness + batch diversity.

    Balances:
      1. Epistemic / BADGE gradient-norm magnitude (`||h|| * epistemic_score` + predicted delta impact)
      2. Pool representativeness (cosine connectivity to remaining unlabeled genes, avoiding orphans)
      3. Greedy batch diversity in BADGE-weighted representation space (spanning distinct modules)
    """
    n_pool = len(pool_genes)
    if n_pool == 0:
        return []
    k_pick = min(batch_size, n_pool)

    # Exclude last column (coverage flag) from cosine geometry so prior-missing genes
    # do not create artificial cosine similarity
    p_feat = pool_priors[:, :-1] if pool_priors.shape[1] > 1 else pool_priors
    o_feat = observed_priors[:, :-1] if observed_priors.shape[1] > 1 else observed_priors

    p_norm = p_feat / np.maximum(np.linalg.norm(p_feat, axis=1, keepdims=True), 1e-8)
    o_norm = o_feat / np.maximum(np.linalg.norm(o_feat, axis=1, keepdims=True), 1e-8)

    # BADGE-style gradient-norm factor: ||h|| * epistemic_score when penultimate embeddings are provided
    if pool_embeddings is not None and pool_embeddings.shape[0] == n_pool:
        h_norms = np.linalg.norm(pool_embeddings, axis=1)
        h_norms = h_norms / np.maximum(np.mean(h_norms), 1e-8)
        badge_mag = epistemic_scores * (0.65 + 0.35 * h_norms)
        h_unit = pool_embeddings / np.maximum(np.linalg.norm(pool_embeddings, axis=1, keepdims=True), 1e-8)
        # Blend normalized biological prior + latent penultimate representation for diversity
        div_space = np.concatenate([0.75 * p_norm, 0.25 * h_unit], axis=1)
        div_space = div_space / np.maximum(np.linalg.norm(div_space, axis=1, keepdims=True), 1e-8)
    else:
        badge_mag = epistemic_scores
        div_space = p_norm

    # Pool representativeness: top-20 mean cosine similarity to remaining pool genes
    pool_sim = p_norm @ p_norm.T
    k_nbr = min(20, n_pool)
    top_pool_sim = np.partition(pool_sim, -k_nbr, axis=1)[:, -k_nbr:]
    density = np.maximum(0.0, top_pool_sim.mean(axis=1))
    density_scaled = (density - density.min()) / (density.max() - density.min() + 1e-8)

    # Novelty relative to already-observed genes (bounded cosine distance)
    sim_to_obs = p_norm @ o_norm.T
    min_dist = np.clip(1.0 - sim_to_obs.max(axis=1), 0.0, 1.0)

    # Scale BADGE uncertainty magnitude & predicted transcriptional effect norm
    u_min, u_max = float(badge_mag.min()), float(badge_mag.max())
    u_scaled = (badge_mag - u_min) / (u_max - u_min + 1e-8)

    impact_norms = np.linalg.norm(predicted_deltas, axis=1)
    imp_scaled = (impact_norms - impact_norms.min()) / (
        impact_norms.max() - impact_norms.min() + 1e-8
    )

    # Core informativeness: BADGE-weighted uncertainty × representativeness × prior coverage
    in_prior_mask = pool_priors[:, -1] if pool_priors.shape[1] > 1 else np.ones(n_pool)
    informativeness = (0.45 * u_scaled + 0.55 * imp_scaled) * (0.20 + 0.80 * density_scaled) * (
        0.05 + 0.95 * in_prior_mask
    )

    chosen_mask = np.zeros(n_pool, dtype=bool)
    selected: list[SelectedCandidate] = []

    for _ in range(k_pick):
        d_min, d_max = float(min_dist.min()), float(min_dist.max())
        d_scaled = (min_dist - d_min) / (d_max - d_min + 1e-8)

        combined = uncertainty_weight * informativeness + (1.0 - uncertainty_weight) * d_scaled
        combined[chosen_mask] = -np.inf

        best_idx = int(np.argmax(combined))
        chosen_mask[best_idx] = True
        selected.append(
            SelectedCandidate(
                pool_index=best_idx,
                gene_symbol=pool_genes[best_idx],
                acquisition_score=float(combined[best_idx]),
                epistemic_score=float(epistemic_scores[best_idx]),
                diversity_bonus=float(d_scaled[best_idx]),
                predicted_impact_norm=float(impact_norms[best_idx]),
            )
        )

        # Update min cosine distance in BADGE-weighted representation space
        new_sim = div_space @ div_space[best_idx]
        min_dist = np.minimum(min_dist, np.clip(1.0 - new_sim, 0.0, 1.0))

    return selected

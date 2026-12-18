"""Stage 2 Active Learning acquisition policy (Epistemic Uncertainty × Density + Diversity)."""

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
) -> list[SelectedCandidate]:
    """Information-density weighted epistemic uncertainty + batch diversity acquisition.

    Balances:
      1. Epistemic uncertainty (`epistemic_scores`)
      2. Pool representativeness (cosine connectivity to remaining unlabeled genes, avoiding orphans)
      3. Greedy batch diversity (ensuring the 20 selected genes span distinct biological modules)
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

    # Pool representativeness: top-20 mean cosine similarity to remaining pool genes
    pool_sim = p_norm @ p_norm.T
    k_nbr = min(20, n_pool)
    top_pool_sim = np.partition(pool_sim, -k_nbr, axis=1)[:, -k_nbr:]
    density = np.maximum(0.0, top_pool_sim.mean(axis=1))
    density_scaled = (density - density.min()) / (density.max() - density.min() + 1e-8)

    # Novelty relative to already-observed genes (bounded cosine distance)
    sim_to_obs = p_norm @ o_norm.T
    min_dist = np.clip(1.0 - sim_to_obs.max(axis=1), 0.0, 1.0)

    # Scale epistemic uncertainty & predicted transcriptional effect magnitude
    u_min, u_max = float(epistemic_scores.min()), float(epistemic_scores.max())
    u_scaled = (epistemic_scores - u_min) / (u_max - u_min + 1e-8)

    impact_norms = np.linalg.norm(predicted_deltas, axis=1)
    imp_scaled = (impact_norms - impact_norms.min()) / (
        impact_norms.max() - impact_norms.min() + 1e-8
    )

    # Core informativeness: uncertain AND representative of unmeasured modules (not isolated orphans)
    in_prior_mask = pool_priors[:, -1] if pool_priors.shape[1] > 1 else np.ones(n_pool)
    informativeness = (0.65 * u_scaled + 0.35 * imp_scaled) * (0.45 + 0.55 * density_scaled) * (
        0.25 + 0.75 * in_prior_mask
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

        # Update min cosine distance to include newly chosen candidate in this batch
        new_sim = p_norm @ p_norm[best_idx]
        min_dist = np.minimum(min_dist, np.clip(1.0 - new_sim, 0.0, 1.0))

    return selected

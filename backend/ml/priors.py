"""Frozen biological gene prior builder (STRING v12 PPI + GO Biological Process + protein text).

Strictly independent of perturbation outcomes and blind test splits (zero data leakage).
Caches deterministic compressed embeddings under `data/priors/frozen_gene_priors.npz`.
"""

from __future__ import annotations

import gzip
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy import sparse
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

from backend.ml.config import DATA_PRIORS_DIR, SPLIT_SEED


@dataclass(frozen=True)
class FrozenGenePriors:
    gene_to_idx: dict[str, int]
    genes: list[str]
    embeddings: np.ndarray  # float32, shape (N_genes, D)
    go_terms_by_gene: dict[str, list[str]]
    string_neighbors_by_gene: dict[str, list[tuple[str, float]]]
    prior_dim: int


def _load_string_info(info_path: Path) -> tuple[dict[str, str], dict[str, str]]:
    """Return (protein_id -> symbol, symbol -> annotation_text)."""
    prot_to_sym: dict[str, str] = {}
    sym_to_text: dict[str, str] = {}
    with gzip.open(info_path, "rt", encoding="utf-8", errors="replace") as fh:
        header = fh.readline()
        _ = header
        for line in fh:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 4:
                continue
            prot_id, symbol, _size, annotation = parts[0], parts[1].strip().upper(), parts[2], parts[3]
            if not symbol:
                continue
            prot_to_sym[prot_id] = symbol
            if symbol not in sym_to_text:
                sym_to_text[symbol] = annotation
    return prot_to_sym, sym_to_text


def _load_go_sets(go_path: Path) -> tuple[dict[str, list[str]], list[str]]:
    """Return (symbol -> list[go_term], sorted_unique_go_terms)."""
    gene_to_terms: dict[str, list[str]] = {}
    all_terms: list[str] = []
    with go_path.open("r", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            parts = [p.strip() for p in line.rstrip("\n").split("\t") if p.strip()]
            if len(parts) < 2:
                continue
            term = parts[0]
            all_terms.append(term)
            for g in parts[1:]:
                sym = g.upper()
                gene_to_terms.setdefault(sym, []).append(term)
    return gene_to_terms, sorted(set(all_terms))


def _load_string_ppi_edges(
    links_path: Path,
    prot_to_sym: dict[str, str],
    min_score: int = 200,
) -> tuple[list[tuple[str, str, float]], dict[str, list[tuple[str, float]]]]:
    """Load symmetric STRING physical interaction edges above `min_score`."""
    edges: list[tuple[str, str, float]] = []
    neighbors: dict[str, list[tuple[str, float]]] = {}
    with gzip.open(links_path, "rt", encoding="utf-8", errors="replace") as fh:
        _ = fh.readline()  # header
        for line in fh:
            parts = line.split()
            if len(parts) < 3:
                continue
            p1, p2, score_str = parts[0], parts[1], parts[2]
            score = int(score_str)
            if score < min_score:
                continue
            s1 = prot_to_sym.get(p1)
            s2 = prot_to_sym.get(p2)
            if not s1 or not s2 or s1 == s2:
                continue
            w = float(score) / 1000.0
            edges.append((s1, s2, w))
            neighbors.setdefault(s1, []).append((s2, w))

    # Keep top-10 highest-confidence neighbors per gene for compact UI/explanation lookup
    top_neighbors: dict[str, list[tuple[str, float]]] = {}
    for sym, nbrs in neighbors.items():
        nbrs_sorted = sorted(nbrs, key=lambda x: x[1], reverse=True)
        seen: set[str] = set()
        deduped: list[tuple[str, float]] = []
        for n_sym, w in nbrs_sorted:
            if n_sym not in seen:
                seen.add(n_sym)
                deduped.append((n_sym, round(w, 3)))
            if len(deduped) >= 10:
                break
        top_neighbors[sym] = deduped
    return edges, top_neighbors


def build_or_load_frozen_priors(
    priors_dir: Path = DATA_PRIORS_DIR,
    force_rebuild: bool = False,
    ppi_dim: int = 128,
    go_dim: int = 128,
    text_dim: int = 64,
) -> FrozenGenePriors:
    """Build or load cached frozen biological priors from STRING v12 + GO BP."""
    cache_npz = priors_dir / "frozen_gene_priors.npz"
    cache_meta = priors_dir / "frozen_gene_priors_meta.json"

    if not force_rebuild and cache_npz.exists() and cache_meta.exists():
        data = np.load(cache_npz, allow_pickle=False)
        meta = json.loads(cache_meta.read_text(encoding="utf-8"))
        genes: list[str] = meta["genes"]
        gene_to_idx = {g: i for i, g in enumerate(genes)}
        return FrozenGenePriors(
            gene_to_idx=gene_to_idx,
            genes=genes,
            embeddings=data["embeddings"].astype(np.float32),
            go_terms_by_gene=meta["go_terms_by_gene"],
            string_neighbors_by_gene={
                k: [(item[0], float(item[1])) for item in v]
                for k, v in meta["string_neighbors_by_gene"].items()
            },
            prior_dim=int(data["embeddings"].shape[1]),
        )

    info_path = priors_dir / "9606.protein.info.v12.0.txt.gz"
    links_path = priors_dir / "9606.protein.physical.links.v12.0.txt.gz"
    go_path = priors_dir / "GO_Biological_Process_2023.txt"

    for p in (info_path, links_path, go_path):
        if not p.exists():
            raise FileNotFoundError(f"Required prior file missing: {p}")

    prot_to_sym, sym_to_text = _load_string_info(info_path)
    gene_to_terms, all_terms = _load_go_sets(go_path)
    edges, top_neighbors = _load_string_ppi_edges(links_path, prot_to_sym, min_score=200)

    universe = sorted(set(sym_to_text.keys()) | set(gene_to_terms.keys()))
    gene_to_idx = {g: i for i, g in enumerate(universe)}
    n_genes = len(universe)

    # 1. STRING PPI normalized adjacency + 1-hop diffused SVD embedding
    rows: list[int] = []
    cols: list[int] = []
    vals: list[float] = []
    for s1, s2, w in edges:
        i = gene_to_idx.get(s1)
        j = gene_to_idx.get(s2)
        if i is not None and j is not None:
            rows.append(i)
            cols.append(j)
            vals.append(w)

    adj = sparse.csr_matrix((vals, (rows, cols)), shape=(n_genes, n_genes), dtype=np.float32)
    adj = adj + adj.T  # ensure symmetry
    # Add self-loop with weight 1.0 and symmetric normalization D^-1/2 A D^-1/2
    adj_self = adj + sparse.eye(n_genes, dtype=np.float32)
    deg = np.asarray(adj_self.sum(axis=1)).ravel()
    inv_sqrt_deg = np.where(deg > 0, 1.0 / np.sqrt(np.maximum(deg, 1e-8)), 0.0).astype(np.float32)
    d_mat = sparse.diags(inv_sqrt_deg)
    norm_adj = d_mat @ adj_self @ d_mat

    svd_ppi = TruncatedSVD(n_components=min(ppi_dim, n_genes - 1), random_state=SPLIT_SEED)
    ppi_emb = svd_ppi.fit_transform(norm_adj).astype(np.float32)
    ppi_emb = normalize(ppi_emb, norm="l2").astype(np.float32)

    # 2. GO Biological Process TF-IDF + SVD embedding
    term_to_idx = {t: k for k, t in enumerate(all_terms)}
    go_rows: list[int] = []
    go_cols: list[int] = []
    for g, terms in gene_to_terms.items():
        gi = gene_to_idx.get(g)
        if gi is None:
            continue
        for t in terms:
            ti = term_to_idx.get(t)
            if ti is not None:
                go_rows.append(gi)
                go_cols.append(ti)

    go_mat = sparse.csr_matrix(
        (np.ones(len(go_rows), dtype=np.float32), (go_rows, go_cols)),
        shape=(n_genes, len(all_terms)),
        dtype=np.float32,
    )
    # IDF weighting over GO terms
    df = np.asarray(go_mat.sum(axis=0)).ravel()
    idf = np.log((1.0 + n_genes) / (1.0 + df)) + 1.0
    go_tfidf = go_mat @ sparse.diags(idf.astype(np.float32))
    svd_go = TruncatedSVD(n_components=min(go_dim, len(all_terms) - 1), random_state=SPLIT_SEED)
    go_emb = svd_go.fit_transform(go_tfidf).astype(np.float32)
    go_emb = normalize(go_emb, norm="l2").astype(np.float32)

    # 3. STRING protein functional annotation text TF-IDF + SVD
    corpus = [sym_to_text.get(g, "") for g in universe]
    vec = TfidfVectorizer(max_features=8192, stop_words="english", ngram_range=(1, 2), min_df=2)
    text_tfidf = vec.fit_transform(corpus)
    svd_text = TruncatedSVD(n_components=min(text_dim, text_tfidf.shape[1] - 1), random_state=SPLIT_SEED)
    text_emb = svd_text.fit_transform(text_tfidf).astype(np.float32)
    text_emb = normalize(text_emb, norm="l2").astype(np.float32)

    # 4. Graph-propagated GO+text representation (captures neighborhood signaling!)
    combined_local = np.concatenate([ppi_emb, go_emb, text_emb], axis=1).astype(np.float32)
    diffused = norm_adj @ combined_local
    diffused = normalize(diffused, norm="l2").astype(np.float32)

    # Concatenate direct + diffused features -> final L2-normalized embedding
    embeddings = np.concatenate([ppi_emb, go_emb, text_emb, diffused[:, : (ppi_dim + go_dim) // 2]], axis=1)
    embeddings = normalize(embeddings, norm="l2").astype(np.float32)

    priors_dir.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(cache_npz, embeddings=embeddings)
    compact_go = {g: terms[:8] for g, terms in gene_to_terms.items()}
    cache_meta.write_text(
        json.dumps(
            {
                "genes": universe,
                "prior_dim": int(embeddings.shape[1]),
                "go_terms_by_gene": compact_go,
                "string_neighbors_by_gene": top_neighbors,
            }
        ),
        encoding="utf-8",
    )

    return FrozenGenePriors(
        gene_to_idx=gene_to_idx,
        genes=universe,
        embeddings=embeddings,
        go_terms_by_gene=compact_go,
        string_neighbors_by_gene=top_neighbors,
        prior_dim=int(embeddings.shape[1]),
    )

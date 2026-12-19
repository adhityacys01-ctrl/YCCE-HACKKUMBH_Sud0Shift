"""Automated tests for Btwin Tissue Context Intelligence (HPA preprocessing, mapping, and API)."""

from __future__ import annotations

import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.ml.tissue_context import (
    HPA_ZIP_PATH,
    TISSUE_METADATA_PATH,
    TISSUE_PARQUET_PATH,
    TissueContextStore,
    download_hpa_dataset,
    initialize_tissue_context,
    preprocess_hpa_tsv,
    strip_ensembl_version,
)


def test_ensembl_id_normalization() -> None:
    assert strip_ensembl_version("ENSG00000141510.18") == "ENSG00000141510"
    assert strip_ensembl_version("  ensg00000124762.2  ") == "ENSG00000124762"
    assert strip_ensembl_version("TP53") is None
    assert strip_ensembl_version("") is None
    assert strip_ensembl_version(None) is None


def test_hpa_download_cache_and_schema_validation() -> None:
    assert HPA_ZIP_PATH.exists(), "HPA raw zip archive should be cached on disk"
    assert TISSUE_PARQUET_PATH.exists(), "Processed parquet should exist on disk"
    assert TISSUE_METADATA_PATH.exists(), "HPA metadata.json should exist on disk"

    zip_path, dl_meta = download_hpa_dataset(force=False)
    assert zip_path == HPA_ZIP_PATH
    df, meta = initialize_tissue_context(force_download=False, force_process=False)

    assert len(df) == meta["processed_row_count"]
    assert meta["unique_tissues"] == df["tissue_id"].nunique()
    assert meta["unique_ensembl_genes"] == df["ensembl_id"].nunique()
    assert meta["zip_sha256"] == dl_meta["zip_sha256"]
    assert meta["implicit_missing_gene_tissue_pairs"] > 0
    assert (df["ntpm"] >= 0).all()
    assert np.isfinite(df["ntpm"]).all()


def test_preprocessing_missing_vs_zero_duplicates_and_ambiguous_mapping() -> None:
    with TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        tsv_path = tmp_dir / "synthetic_hpa.tsv"
        parquet_path = tmp_dir / "tissue.parquet"
        meta_path = tmp_dir / "meta.json"

        # Notice reordered columns, exact duplicate, duplicate pair (10.0 vs 20.0), missing nTPM, 0.0 nTPM, negative value, and symbol shared by two Ensembl IDs
        rows = [
            {"Tissue": "liver", "nTPM": "15.2", "Gene name": "CDKN1A", "Gene": "ENSG00000124762.5"},
            {"Tissue": "liver", "nTPM": "15.2", "Gene name": "CDKN1A", "Gene": "ENSG00000124762.5"},  # exact duplicate
            {"Tissue": "cerebral cortex", "nTPM": "0.0", "Gene name": "CDKN1A", "Gene": "ENSG00000124762.5"},  # true zero
            {"Tissue": "liver", "nTPM": "10.0", "Gene name": "DUPGENE", "Gene": "ENSG00000000001.1"},
            {"Tissue": "liver", "nTPM": "20.0", "Gene name": "DUPGENE", "Gene": "ENSG00000000001.2"},  # median -> 15.0
            {"Tissue": "cerebral cortex", "nTPM": "", "Gene name": "DUPGENE", "Gene": "ENSG00000000001.1"},  # missing -> NaN
            {"Tissue": "liver", "nTPM": "-3.5", "Gene name": "NEG", "Gene": "ENSG00000000002"},  # invalid negative
            {"Tissue": "liver", "nTPM": "5.0", "Gene name": "AMBIG", "Gene": "ENSG00000000003"},
            {"Tissue": "liver", "nTPM": "8.0", "Gene name": "AMBIG", "Gene": "ENSG00000000004"},
        ]
        pd.DataFrame(rows).to_csv(tsv_path, sep="\t", index=False)

        df, meta = preprocess_hpa_tsv(
            tsv_path=tsv_path,
            source_meta={"hpa_version": "test"},
            parquet_path=parquet_path,
            metadata_path=meta_path,
        )
        assert meta["exact_duplicates_removed"] == 1
        assert meta["duplicate_gene_tissue_pairs_resolved"] == 1
        assert meta["missing_or_invalid_ntpm_rows"] == 2

        store = TissueContextStore(df=df, metadata=meta)
        mapped = store.map_dataset_genes(
            ["CDKN1A", "DUPGENE", "AMBIG", "UNKNOWN_GENE"],
            ["ENSG00000124762.9", None, None, None],
        )
        assert [m.mapping_status for m in mapped] == ["matched", "matched", "ambiguous", "unmatched"]

        liver_vals = store.lookup_tissue_values(mapped, "liver")
        cortex_vals = store.lookup_tissue_values(mapped, "cerebral_cortex")
        assert abs(float(liver_vals[0]) - 15.2) < 1e-4
        assert abs(float(liver_vals[1]) - 15.0) < 1e-4
        assert float(cortex_vals[0]) == 0.0  # True zero preserved
        assert math.isnan(float(cortex_vals[1]))  # Missing measurement stays NaN, never 0.0!


def test_tissue_context_api_and_prediction_invariance() -> None:
    with TestClient(app) as client:
        # 1. Status & metadata endpoints
        st = client.get("/api/tissue-context/status")
        assert st.status_code == 200, st.text
        st_json = st.json()
        assert st_json["status"] == "ready"
        assert st_json["dataset_ready"] is True
        assert st_json["unique_tissues"] >= 40
        assert "K562" in st_json["available_cell_lines"]

        meta = client.get("/api/tissue-context/metadata")
        assert meta.status_code == 200, meta.text
        meta_json = meta.json()
        assert "proteinatlas.org" in meta_json["source_url"]
        assert "CC BY 4.0" in meta_json["license"]

        tissues_resp = client.get("/api/tissue-context/tissues", params={"search": "liver"})
        assert tissues_resp.status_code == 200
        assert any(t["tissue_id"] == "liver" for t in tissues_resp.json()["tissues"])

        # 2. Pick a real blind-holdout gene from K562 and test across two tissues
        blind_gene = client.get("/genes", params={"datasetId": "k562", "split": "blind", "limit": 1}).json()["genes"][0]["symbol"]

        res_a = client.post(
            "/api/tissue-context/analyze",
            json={"cell_line": "K562", "target_gene": blind_gene, "tissue": "liver", "min_ntpm": 1.0, "top_k": 50},
        )
        assert res_a.status_code == 200, res_a.text
        data_a = res_a.json()

        res_b = client.post(
            "/api/tissue-context/analyze",
            json={"cell_line": "K562", "target_gene": blind_gene, "tissue": "cerebral_cortex", "min_ntpm": 1.0, "top_k": 50},
        )
        assert res_b.status_code == 200, res_b.text
        data_b = res_b.json()

        assert data_a["total_predicted_genes"] == 2000
        assert data_b["total_predicted_genes"] == 2000
        assert data_a["matched_genes"] == data_b["matched_genes"]
        assert data_b["prediction_cache_hit"] is True

        # Core invariant: identical original model predictions regardless of tissue choice
        vec_a = [(r["gene"], r["predicted_delta"], r["predicted_uncertainty"]) for r in data_a["all_genes"]]
        vec_b = [(r["gene"], r["predicted_delta"], r["predicted_uncertainty"]) for r in data_b["all_genes"]]
        assert vec_a == vec_b, "Model predictions changed when switching tissues!"

        # Check ranking by abs(predicted_delta), signed delta preservation, and threshold rule
        scores = [r["ranking_score"] for r in data_a["results"]]
        assert scores == sorted(scores, reverse=True)
        assert all(
            r["mapping_status"] == "matched" and r["ntpm"] is not None and r["ntpm"] >= 1.0
            for r in data_a["results"]
        )
        assert any(r["direction"] == "increase" and r["predicted_delta"] > 0 for r in data_a["results"])
        assert any(r["direction"] == "decrease" and r["predicted_delta"] < 0 for r in data_a["results"])

        # Higher threshold strictly reduces or preserves qualifying count
        res_strict = client.post(
            "/api/tissue-context/analyze",
            json={"cell_line": "K562", "target_gene": blind_gene, "tissue": "liver", "min_ntpm": 50.0, "top_k": 50},
        ).json()
        assert res_strict["tissue_relevant_genes"] < data_a["tissue_relevant_genes"]

        # 3. Tissue comparison partition & invariance
        cmp_resp = client.post(
            "/api/tissue-context/compare",
            json={
                "cell_line": "K562",
                "target_gene": blind_gene,
                "tissue_a": "liver",
                "tissue_b": "cerebral_cortex",
                "min_ntpm": 5.0,
                "top_k": 50,
            },
        )
        assert cmp_resp.status_code == 200, cmp_resp.text
        cmp_data = cmp_resp.json()
        assert cmp_data["prediction_cache_hit"] is True
        partition_sum = (
            cmp_data["expressed_both_count"]
            + cmp_data["only_tissue_a_count"]
            + cmp_data["only_tissue_b_count"]
            + cmp_data["below_threshold_both_count"]
            + cmp_data["unmatched_or_missing_count"]
        )
        assert partition_sum == cmp_data["total_predicted_genes"]
        assert cmp_data["only_tissue_a_count"] > 0 or cmp_data["only_tissue_b_count"] > 0

        # 4. Also verify RPE1 & HepG2 work cleanly + error handling for bad inputs
        for cl in ("RPE1", "HepG2"):
            ok = client.post(
                "/api/tissue-context/analyze",
                json={"cell_line": cl, "target_gene": "AATF", "tissue": "liver", "min_ntpm": 1.0, "top_k": 25},
            )
            assert ok.status_code == 200, ok.text
            assert ok.json()["matched_genes"] > 1800

        bad_cell = client.post(
            "/api/tissue-context/analyze",
            json={"cell_line": "UNKNOWN_LINE", "target_gene": "AATF", "tissue": "liver"},
        )
        assert bad_cell.status_code == 404

        bad_gene = client.post(
            "/api/tissue-context/analyze",
            json={"cell_line": "K562", "target_gene": "NONEXISTENT_XYZ_999", "tissue": "liver"},
        )
        assert bad_gene.status_code == 404

        bad_tissue = client.post(
            "/api/tissue-context/analyze",
            json={"cell_line": "K562", "target_gene": "AATF", "tissue": "atlantis_tissue"},
        )
        assert bad_tissue.status_code == 404

        print(
            f"[tissue_context] ALL TESTS PASSED "
            f"(K562 blind={blind_gene}, coverage={data_a['mapping_coverage']:.3f}, "
            f"liver={data_a['tissue_relevant_genes']}, cortex={data_b['tissue_relevant_genes']})"
        )


if __name__ == "__main__":
    test_ensembl_id_normalization()
    test_hpa_download_cache_and_schema_validation()
    test_preprocessing_missing_vs_zero_duplicates_and_ambiguous_mapping()
    test_tissue_context_api_and_prediction_invariance()

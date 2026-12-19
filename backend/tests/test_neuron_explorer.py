"""Automated verification tests for Neuron Experiment Explorer (GSE152988 Tian et al.)."""

from __future__ import annotations

import math
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.ml.neuron_explorer import (
    NEURON_CSV_PATH,
    NEURON_GZ_PATH,
    NEURON_METADATA_PATH,
    NEURON_PARQUET_PATH,
    NeuronExplorerStore,
    classify_differential_expression,
    download_neuron_dataset,
    initialize_neuron_explorer,
    preprocess_neuron_csv,
)


def test_neuron_download_cache_and_schema_integrity() -> None:
    assert NEURON_GZ_PATH.exists(), "Raw GSE152988 .csv.gz archive must be cached locally"
    assert NEURON_PARQUET_PATH.exists(), "Processed neuron parquet file must exist"
    assert NEURON_METADATA_PATH.exists(), "Neuron metadata.json must exist"

    gz_path, dl_meta = download_neuron_dataset(force=False)
    assert gz_path == NEURON_GZ_PATH
    df, meta = initialize_neuron_explorer(force_download=False, force_process=False)

    assert len(df) == meta["total_measured_genes"] == 14254
    assert meta["accession"] == "GSE152988"
    assert meta["gz_sha256"] == dl_meta["gz_sha256"]
    assert meta["contrast_verified"] is True
    assert meta["inverted_to_ko_vs_wt"] is True
    assert int(df["padj"].isna().sum()) == 4720
    assert int(df["pvalue"].isna().sum()) == 31


def test_contrast_orientation_verification_and_missing_padj_classification() -> None:
    assert (
        classify_differential_expression(3.0, None, True, 0.05, 1.0)
        == "Unknown"
    )
    assert (
        classify_differential_expression(2.5, math.nan, True, 0.05, 1.0)
        == "Unknown"
    )
    assert (
        classify_differential_expression(1.0, 0.049, True, 0.05, 1.0)
        == "Upregulated"
    )
    assert (
        classify_differential_expression(-1.0, 0.049, True, 0.05, 1.0)
        == "Downregulated"
    )
    assert (
        classify_differential_expression(1.5, 0.05, True, 0.05, 1.0)
        == "Not significant"
    )
    # Must never claim directional upregulation when contrast orientation is unverified
    assert (
        classify_differential_expression(3.0, 1e-6, False, 0.05, 1.0)
        == "Not significant"
    )

    with TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        csv_path = tmp_dir / "synthetic_neuron.csv"
        parquet_path = tmp_dir / "neuron.parquet"
        meta_path = tmp_dir / "meta.json"

        rows = [
            # Simulated KO_vs_WT orientation (PSAP negative) + zero p-value + missing padj + exact duplicate
            {
                "Unnamed: 0": "ENSG00000197746.4",
                "baseMean": 400.0,
                "log2FoldChange": -1.8,
                "lfcSE": 0.1,
                "stat": -18.0,
                "pvalue": 0.0,
                "padj": 0.0,
                "Gene_symbol": "PSAP",
            },
            {
                "Unnamed: 0": "ENSG00000197746.4",
                "baseMean": 400.0,
                "log2FoldChange": -1.8,
                "lfcSE": 0.1,
                "stat": -18.0,
                "pvalue": 0.0,
                "padj": 0.0,
                "Gene_symbol": "PSAP",
            },
            {
                "Unnamed: 0": "ENSG00000000001",
                "baseMean": 50.0,
                "log2FoldChange": 1.5,
                "lfcSE": 0.2,
                "stat": 7.5,
                "pvalue": 1e-5,
                "padj": np.nan,
                "Gene_symbol": "MISS_PADJ",
            },
        ]
        pd.DataFrame(rows).to_csv(csv_path, index=False)
        df, meta = preprocess_neuron_csv(
            csv_path=csv_path,
            source_meta={"accession": "TEST"},
            parquet_path=parquet_path,
            metadata_path=meta_path,
        )
        assert meta["exact_duplicates_removed"] == 1
        assert meta["contrast_verified"] is True
        assert meta["inverted_to_ko_vs_wt"] is False
        assert math.isnan(float(df.loc[df["gene_symbol"] == "MISS_PADJ", "padj"].iloc[0]))


def test_published_csv_spot_check_and_api_end_to_end() -> None:
    # Independently verify directly against published raw CSV
    raw_df = pd.read_csv(NEURON_CSV_PATH)
    raw_psap = raw_df.loc[raw_df["Unnamed: 0"] == "ENSG00000197746"].iloc[0]
    raw_tfrc = raw_df.loc[raw_df["Unnamed: 0"] == "ENSG00000072274"].iloc[0]
    raw_slc7a11 = raw_df.loc[raw_df["Unnamed: 0"] == "ENSG00000151012"].iloc[0]

    with TestClient(app) as client:
        st = client.get("/api/neurons/status")
        assert st.status_code == 200, st.text
        assert st.json()["accession"] == "GSE152988"
        assert st.json()["contrast_verified"] is True

        exp = client.get("/api/neurons/experiments")
        assert exp.status_code == 200
        assert len(exp.json()["experiments"]) == 1
        assert exp.json()["experiments"][0]["experiment_id"] == "PSAP_KO_vs_WT"

        meta = client.get("/api/neurons/metadata")
        assert meta.status_code == 200
        assert meta.json()["total_measured_genes"] == 14254

        # Analyze default thresholds (0.05, 1.0)
        res = client.post(
            "/api/neurons/analyze",
            json={
                "experiment": "PSAP_KO_vs_WT",
                "max_adjusted_pvalue": 0.05,
                "min_absolute_log2fc": 1.0,
                "top_k": 20,
                "pvalue_scale": "padj",
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()
        s = data["summary"]
        assert s["total_measured_genes"] == 14254
        assert s["upregulated_genes"] == 25
        assert s["downregulated_genes"] == 30
        assert s["significant_genes"] == 55
        assert s["missing_significance_genes"] == 4720
        assert (
            s["upregulated_genes"]
            + s["downregulated_genes"]
            + s["not_significant_genes"]
            + s["missing_significance_genes"]
        ) == s["total_measured_genes"]

        # Volcano plot consistency
        vol = data["volcano"]
        assert vol["plotted_count"] + vol["excluded_missing_count"] == 14254
        assert vol["excluded_missing_count"] == 4720
        assert len(vol["genes"]) == vol["plotted_count"]

        # Spot-check normalized log2FC matches exact negated published raw CSV
        psap = client.get("/api/neurons/genes/PSAP")
        assert psap.status_code == 200
        psap_m = psap.json()["matches"][0]
        assert abs(psap_m["log2fc"] - (-float(raw_psap["log2FoldChange"]))) < 1e-5
        assert psap_m["classification"] == "Downregulated"
        assert len(psap.json()["hpa_reference_expression"]) >= 3

        tfrc = client.get("/api/neurons/genes/TFRC").json()["matches"][0]
        assert abs(tfrc["log2fc"] - (-float(raw_tfrc["log2FoldChange"]))) < 1e-5
        assert tfrc["classification"] == "Upregulated"

        slc = client.get("/api/neurons/genes/SLC7A11").json()["matches"][0]
        assert slc["padj"] is None
        assert math.isnan(float(raw_slc7a11["padj"]))
        assert slc["classification"] == "Unknown"

        # Cache hit on raw pvalue scale + search/filter check
        res2 = client.post(
            "/api/neurons/analyze",
            json={
                "experiment": "PSAP_KO_vs_WT",
                "max_adjusted_pvalue": 0.05,
                "min_absolute_log2fc": 1.0,
                "top_k": 20,
                "pvalue_scale": "pvalue",
                "search": "TFRC",
                "classification": "Upregulated",
            },
        )
        assert res2.status_code == 200
        d2 = res2.json()
        assert d2["cache_hit"] is True
        assert d2["volcano"]["excluded_missing_count"] == 31
        assert d2["table_total"] == 1
        assert d2["genes_page"][0]["gene_symbol"] == "TFRC"

        # CSV export check
        exp_csv = client.get("/api/neurons/export", params={"classification": "Upregulated"})
        assert exp_csv.status_code == 200
        csv_lines = exp_csv.text.strip().splitlines()
        assert len(csv_lines) == 26  # header + 25 Upregulated genes

        # Unsupported experiment / missing gene error handling
        assert (
            client.post("/api/neurons/analyze", json={"experiment": "INVALID_EXP"}).status_code
            == 404
        )
        assert client.get("/api/neurons/genes/NONEXISTENT_GENE_999").status_code == 404

        print(
            "[neuron_explorer] ALL TESTS PASSED "
            f"(14254 measured genes, 25 up / 30 down / 4720 missing padj, "
            f"PSAP={psap_m['log2fc']:.4f}, TFRC={tfrc['log2fc']:.4f})"
        )


if __name__ == "__main__":
    test_neuron_download_cache_and_schema_integrity()
    test_contrast_orientation_verification_and_missing_padj_classification()
    test_published_csv_spot_check_and_api_end_to_end()

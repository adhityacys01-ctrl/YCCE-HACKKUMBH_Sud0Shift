"""End-to-end FastAPI integration tests using real trained K562 and RPE1 models & splits."""

from __future__ import annotations

import time

from fastapi.testclient import TestClient

from backend.app.main import app


def _verify_dataset_endpoints(client: TestClient, dataset_id: str) -> None:
    r = client.get(f"/datasets/{dataset_id}")
    assert r.status_code == 200, r.text
    detail = r.json()
    assert detail["id"] == dataset_id
    assert len(detail["topHvgPreview"]) == 20
    expected_blind_count = detail["splits"]["blindCount"]

    # 1. Query blind-split genes: must NEVER expose observedDeltaY
    r = client.get("/genes", params={"datasetId": dataset_id, "split": "blind", "limit": 5})
    assert r.status_code == 200, r.text
    genes = r.json()["genes"]
    assert len(genes) == 5
    blind_gene = genes[0]["symbol"]

    r = client.post(
        "/predict",
        json={"datasetId": dataset_id, "targetGene": blind_gene, "topKDegs": 25, "includePriors": True},
    )
    assert r.status_code == 200, r.text
    pred = r.json()
    assert pred["datasetId"] == dataset_id
    assert pred["targetGene"] == blind_gene
    assert pred["split"] == "blind"
    assert pred["observedAvailable"] is False
    assert pred["provenance"] == "predicted"
    assert len(pred["topDegs"]) == 25
    assert all(row["observedDeltaY"] is None for row in pred["topDegs"])
    assert pred["predictedDeltaYNorm"] > 0
    assert any(ctx["source"] == "GO Pathway Enrichment" for ctx in pred["priorContext"]), (
        f"{dataset_id}: expected GO Pathway Enrichment in priorContext"
    )

    # 2. Query train-split gene: safe observedDeltaY overlay must be populated
    r = client.get("/genes", params={"datasetId": dataset_id, "split": "train", "limit": 5})
    assert r.status_code == 200, r.text
    train_gene = r.json()["genes"][0]["symbol"]
    r = client.post(
        "/predict",
        json={"datasetId": dataset_id, "targetGene": train_gene, "topKDegs": 20, "includePriors": True},
    )
    assert r.status_code == 200, r.text
    train_pred = r.json()
    assert train_pred["split"] == "train"
    assert train_pred["observedAvailable"] is True
    assert all(row["observedDeltaY"] is not None for row in train_pred["topDegs"])

    # 3. Metrics & uncertainty endpoints
    r = client.get("/metrics", params={"datasetId": dataset_id})
    assert r.status_code == 200, r.text
    metrics = r.json()
    assert metrics["datasetId"] == dataset_id
    assert metrics["leakageVerified"] is True
    btwin_row = next(row for row in metrics["baselines"] if row["modelName"] == "Btwin Residual MLP Ensemble")
    assert btwin_row["beatsPerturbationMean"] is True
    assert btwin_row["beatsRandomAcquisition"] is True
    assert metrics["pds"] > 0.60
    assert metrics["alcAuc"] > 0.60

    r = client.get("/uncertainty", params={"datasetId": dataset_id})
    assert r.status_code == 200, r.text
    unc = r.json()
    assert unc["datasetId"] == dataset_id
    assert unc["spearmanRho"] > 0.25
    assert len(unc["points"]) == expected_blind_count

    r = client.get("/experiments/history", params={"datasetId": dataset_id})
    assert r.status_code == 200, r.text
    assert len(r.json()["rounds"]) == 10

    r = client.get("/evaluation/export", params={"datasetId": dataset_id})
    assert r.status_code == 200, r.text
    export = r.json()
    assert export["datasetId"] == dataset_id
    assert "MED-01" in export["markdownReport"]

    print(
        f"[{dataset_id}] API OK (blind={blind_gene}, train={train_gene}, PDS={metrics['pds']}, "
        f"ALC-AUC={metrics['alcAuc']}, rho={unc['spearmanRho']}, latency={pred['latencyMs']}ms)"
    )


def _verify_live_10_round_speed(client: TestClient, dataset_id: str = "k562") -> None:
    t0 = time.perf_counter()
    r = client.post(
        "/experiments/start",
        json={"datasetId": dataset_id, "seed": 42, "roundsTotal": 10, "batchSize": 20, "randomSeedsCount": 5},
    )
    assert r.status_code == 200, r.text
    status = r.json()
    exp_id = status["experimentId"]
    for _ in range(9):
        r = client.post("/experiments/next", json={"experimentId": exp_id, "datasetId": dataset_id})
        assert r.status_code == 200, r.text
        status = r.json()
    elapsed_s = time.perf_counter() - t0
    assert status["currentRound"] == 10
    assert status["state"] == "Completed"
    assert elapsed_s < 30.0, f"Live 10-round loop exceeded 30s budget: {elapsed_s:.2f}s"
    print(f"[{dataset_id}] Live 10-round AL loop OK in {elapsed_s:.2f}s (sub-30s verified)")


def run_api_smoke_tests() -> None:
    with TestClient(app) as client:
        r = client.get("/health")
        assert r.status_code == 200
        health = r.json()
        assert health["status"] == "ok"
        assert health["gpuAvailable"] is True
        assert health["activeDatasetId"] == "k562"

        r = client.get("/datasets")
        assert r.status_code == 200
        datasets = r.json()
        dataset_ids = {d["id"] for d in datasets}
        assert {"k562", "rpe1", "hepg2"}.issubset(dataset_ids), f"Expected k562, rpe1, hepg2, got {dataset_ids}"
        for d in datasets:
            assert d["splits"]["leakageVerified"] is True

        # Verify dataset activation switching works cleanly across all 3 datasets
        for ds in ("rpe1", "hepg2", "k562"):
            r = client.post(f"/datasets/{ds}/activate")
            assert r.status_code == 200, r.text
            assert r.json()["isActive"] is True
            assert client.get("/health").json()["activeDatasetId"] == ds

        for dataset_id in ("k562", "rpe1", "hepg2"):
            _verify_dataset_endpoints(client, dataset_id)

        _verify_live_10_round_speed(client, "k562")

        print("ALL FASTAPI INTEGRATION TESTS PASSED (k562 + rpe1 + hepg2 + live 10-round AL)")


def test_api_endpoints_k562_and_rpe1() -> None:
    run_api_smoke_tests()


if __name__ == "__main__":
    run_api_smoke_tests()

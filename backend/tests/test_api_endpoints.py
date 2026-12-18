"""End-to-end FastAPI integration tests using real trained K562 model & splits."""

from __future__ import annotations

from fastapi.testclient import TestClient

from backend.app.main import app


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
        assert len(datasets) >= 1 and datasets[0]["id"] == "k562"
        assert datasets[0]["splits"]["leakageVerified"] is True

        r = client.get("/datasets/k562")
        assert r.status_code == 200
        assert len(r.json()["topHvgPreview"]) == 20

        # Query blind-split genes so we test on a genuinely held-out gene
        r = client.get("/genes", params={"datasetId": "k562", "split": "blind", "limit": 5})
        assert r.status_code == 200
        genes = r.json()["genes"]
        assert len(genes) == 5
        blind_gene = genes[0]["symbol"]

        r = client.post(
            "/predict",
            json={"datasetId": "k562", "targetGene": blind_gene, "topKDegs": 25, "includePriors": True},
        )
        assert r.status_code == 200
        pred = r.json()
        assert pred["targetGene"] == blind_gene
        assert pred["split"] == "blind"
        assert pred["provenance"] == "predicted"
        assert len(pred["topDegs"]) == 25
        assert pred["predictedDeltaYNorm"] > 0

        r = client.get("/metrics", params={"datasetId": "k562"})
        assert r.status_code == 200
        metrics = r.json()
        assert metrics["pds"] > 0.70
        assert metrics["alcAuc"] > 0.68

        r = client.get("/uncertainty", params={"datasetId": "k562"})
        assert r.status_code == 200
        unc = r.json()
        assert unc["spearmanRho"] > 0.15
        assert len(unc["points"]) == 411

        r = client.get("/experiments/history", params={"datasetId": "k562"})
        assert r.status_code == 200
        assert len(r.json()["rounds"]) == 10

        r = client.get("/evaluation/export", params={"datasetId": "k562"})
        assert r.status_code == 200
        assert "MED-01" in r.json()["markdownReport"]

        print(f"ALL FASTAPI INTEGRATION TESTS PASSED (tested blind gene={blind_gene}, PDS={metrics['pds']}, latency={pred['latencyMs']}ms)")


if __name__ == "__main__":
    run_api_smoke_tests()

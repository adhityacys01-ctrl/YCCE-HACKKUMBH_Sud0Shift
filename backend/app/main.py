"""FastAPI entrypoint for Btwin MED-01 virtual cell prediction & active-learning backend."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from backend.app.schemas import (
    DatasetDetail,
    DatasetSummary,
    EvaluationExportResponse,
    ExperimentHistoryResponse,
    ExperimentStatusResponse,
    GeneDirectoryResponse,
    HealthResponse,
    MetricsResponse,
    PredictionRequest,
    PredictionResponse,
    RunNextRoundRequest,
    StartExperimentRequest,
    UncertaintyResponse,
)
from backend.app.service import BtwinService

_service: BtwinService | None = None


def get_service() -> BtwinService:
    global _service
    if _service is None:
        _service = BtwinService()
    return _service


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_service()
    yield


app = FastAPI(
    title="Btwin MED-01 API",
    version="1.0.0",
    description="Virtual Cell perturbation predictor, epistemic uncertainty estimator, and 10-round active-learning backend.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return get_service().get_health()


@app.get("/datasets", response_model=list[DatasetSummary])
def list_datasets() -> list[DatasetSummary]:
    return get_service().list_datasets()


@app.post("/datasets/upload", response_model=DatasetDetail)
async def upload_dataset(
    file: UploadFile = File(...),
    name: str | None = Form(default=None),
    cellLine: str | None = Form(default=None),
    splitSeed: int = Form(default=42),
    activate: bool = Form(default=True),
) -> DatasetDetail:
    if not file.filename or not file.filename.endswith(".h5ad"):
        raise HTTPException(status_code=400, detail="Only .h5ad AnnData files are supported.")
    raw_bytes = await file.read()
    try:
        return get_service().register_uploaded_dataset(
            raw_bytes=raw_bytes,
            filename=file.filename,
            name=name,
            cell_line=cellLine,
            split_seed=splitSeed,
            activate=activate,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to ingest .h5ad dataset: {exc}") from exc


@app.get("/datasets/{dataset_id}", response_model=DatasetDetail)
def get_dataset_detail(dataset_id: str) -> DatasetDetail:
    try:
        return get_service().get_dataset_detail(dataset_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/datasets/{dataset_id}/activate", response_model=DatasetDetail)
def activate_dataset(dataset_id: str) -> DatasetDetail:
    try:
        return get_service().activate_dataset(dataset_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/genes", response_model=GeneDirectoryResponse)
def get_genes(
    datasetId: str = Query(...),
    search: str | None = Query(default=None),
    split: str | None = Query(default=None),
    hvgOnly: bool | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> GeneDirectoryResponse:
    try:
        return get_service().get_genes(
            dataset_id=datasetId,
            search=search,
            split=split,
            hvg_only=hvgOnly,
            limit=limit,
            offset=offset,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/predict", response_model=PredictionResponse)
def predict(req: PredictionRequest) -> PredictionResponse:
    try:
        return get_service().predict(req)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/experiments/start", response_model=ExperimentStatusResponse)
def start_experiment(req: StartExperimentRequest) -> ExperimentStatusResponse:
    try:
        return get_service().start_experiment(
            dataset_id=req.datasetId,
            seed=req.seed,
            rounds_total=req.roundsTotal,
            batch_size=req.batchSize,
            random_seeds_count=req.randomSeedsCount,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/experiments/next", response_model=ExperimentStatusResponse)
def run_next_round(req: RunNextRoundRequest) -> ExperimentStatusResponse:
    try:
        return get_service().run_next_round(
            experiment_id=req.experimentId,
            dataset_id=req.datasetId,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/experiments/status", response_model=ExperimentStatusResponse)
def experiment_status(
    datasetId: str = Query(...),
    experimentId: str | None = Query(default=None),
) -> ExperimentStatusResponse:
    try:
        return get_service().get_experiment_status(dataset_id=datasetId, experiment_id=experimentId)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/experiments/history", response_model=ExperimentHistoryResponse)
def experiment_history(
    datasetId: str = Query(...),
    experimentId: str | None = Query(default=None),
) -> ExperimentHistoryResponse:
    try:
        return get_service().get_experiment_history(dataset_id=datasetId, experiment_id=experimentId)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/metrics", response_model=MetricsResponse)
def metrics(
    datasetId: str = Query(...),
    experimentId: str | None = Query(default=None),
) -> MetricsResponse:
    try:
        return get_service().get_metrics(dataset_id=datasetId, experiment_id=experimentId)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/uncertainty", response_model=UncertaintyResponse)
def uncertainty(datasetId: str = Query(...)) -> UncertaintyResponse:
    try:
        return get_service().get_uncertainty(dataset_id=datasetId)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/evaluation/export", response_model=EvaluationExportResponse)
def export_evaluation(
    datasetId: str = Query(...),
    experimentId: str | None = Query(default=None),
) -> EvaluationExportResponse:
    try:
        return get_service().export_evaluation(dataset_id=datasetId, experiment_id=experimentId)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

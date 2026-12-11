from fastapi import FastAPI
from pydantic import BaseModel
from typing import List
from app.allocation.optimizer import ArtisanInput, compute_weighted_allocation
from app.forecasting.baseline import baseline_demand_forecast

app = FastAPI(title="Kottrav.ai AI & Optimization Engine", version="1.0.0")


class AllocationRequest(BaseModel):
    total_quantity: int
    artisans: List[ArtisanInput]


class ForecastRequest(BaseModel):
    historical_quantities: List[int]


@app.get("/health")
def health():
    return {"status": "ok", "engine": "kottrav-ai-python"}


@app.post("/allocate")
def allocate(req: AllocationRequest):
    items = compute_weighted_allocation(req.total_quantity, req.artisans)
    return {"allocations": [item.model_dump() for item in items]}


@app.post("/forecast")
def forecast(req: ForecastRequest):
    return baseline_demand_forecast(req.historical_quantities)

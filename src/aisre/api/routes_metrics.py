from fastapi import APIRouter, Request
from fastapi.responses import PlainTextResponse

router = APIRouter()

PROMETHEUS_CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8"


@router.get("/metrics")
async def metrics_endpoint(request: Request) -> PlainTextResponse:
    metrics = request.app.state.metrics
    pending = len(request.app.state.investigation_tasks)
    return PlainTextResponse(content=metrics.render(pending=pending), media_type=PROMETHEUS_CONTENT_TYPE)

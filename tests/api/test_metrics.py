"""Testes da Issue #5: endpoint /metrics Prometheus e isolamento do Ingress."""

from pathlib import Path

import yaml
from fastapi.testclient import TestClient

from aisre.api.main import create_app
from aisre.config import Settings
from aisre.schemas import RCA, Evidence


def test_metrics_endpoint_exposes_prometheus_format_and_counts_outcomes():
    async def ok_investigator(_alert):
        return RCA(
            cause="OOMKilled",
            confidence=0.8,
            evidence=[Evidence(kind="k8s", ref="k8s:pod/api", summary="oom")],
        )

    settings = Settings(_env_file=None, webhook_token="tok")
    app = create_app(settings, investigator=ok_investigator)
    with TestClient(app) as client:
        r0 = client.get("/metrics")
        assert r0.status_code == 200
        assert "text/plain" in r0.headers["content-type"]
        assert 'aisre_investigations_total{outcome="rca"} 0' in r0.text
        assert "aisre_investigation_duration_seconds_count 0" in r0.text

        post = client.post(
            "/alerts/webhook",
            headers={"Authorization": "Bearer tok"},
            json={"alerts": [{"status": "firing", "labels": {"alertname": "OOM"}, "startsAt": "2026-12-01T10:00:00Z"}]},
        )
        assert post.status_code == 202

        r1 = client.get("/metrics")
        assert 'aisre_investigations_total{outcome="rca"} 1' in r1.text
        assert "aisre_investigation_duration_seconds_count 1" in r1.text
        assert "aisre_investigations_in_flight 0" in r1.text


def test_metrics_counts_unknown_failed_and_tokens():
    async def boom(_alert):
        raise RuntimeError("falha")

    settings = Settings(_env_file=None, webhook_token="tok")
    app = create_app(settings, investigator=boom)
    app.state.metrics.add_tokens("local", "qwen2.5:7b", 120, 45)
    with TestClient(app) as client:
        client.post(
            "/alerts/webhook",
            headers={"Authorization": "Bearer tok"},
            json={"alerts": [{"status": "firing", "labels": {"alertname": "Boom"}, "startsAt": "2026-12-01T10:00:00Z"}]},
        )
        body = client.get("/metrics").text
        assert 'aisre_investigations_total{outcome="failed"} 1' in body
        assert 'aisre_llm_tokens_total{provider="local",model="qwen2.5:7b",direction="input"} 120' in body
        assert 'aisre_llm_tokens_total{provider="local",model="qwen2.5:7b",direction="output"} 45' in body


def test_metrics_is_not_exposed_in_helm_ingress_public_prefixes():
    root = Path(__file__).resolve().parents[2]
    values = yaml.safe_load((root / "deploy/helm/aisre/values.yaml").read_text(encoding="utf-8"))
    prefixes = values["ingress"]["publicPrefixes"]
    assert "/metrics" not in prefixes

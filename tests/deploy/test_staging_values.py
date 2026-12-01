"""Testes da Issue #7: values-staging.example.yaml e renderização do teto de tokens no chart."""

import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
CHART = ROOT / "deploy" / "helm" / "aisre"
STAGING_VALUES = CHART / "values-staging.example.yaml"


def test_staging_values_example_has_safe_defaults_and_both_options_documented():
    text = STAGING_VALUES.read_text(encoding="utf-8")
    data = yaml.safe_load(text)
    assert data["secrets"]["existingSecret"] == "aisre-secrets"
    assert data["secrets"]["create"] is False
    assert data["llm"]["provider"] == "local"
    assert data["llm"]["externalConsent"] is False
    assert data["llm"]["maxTokensPerInvestigation"] > 0
    assert data["postgres"]["enabled"] is True
    assert data["postgres"]["auth"]["existingSecret"] == "aisre-postgres"
    assert data["auth"]["cookieSecure"] is True
    assert data["ingress"]["enabled"] is True
    assert data["ingress"]["webhook"]["enabled"] is False
    assert data["networkPolicy"]["enabled"] is True
    # Opções alternativas documentadas em comentário
    assert "provider: anthropic" in text and "externalConsent: true" in text
    assert "aisre-postgres-external" in text


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm não instalado")
def test_helm_lint_and_template_with_staging_values():
    lint = subprocess.run(
        ["helm", "lint", str(CHART), "-f", str(STAGING_VALUES)],
        capture_output=True,
        text=True,
    )
    assert lint.returncode == 0, lint.stderr + lint.stdout
    rendered = subprocess.run(
        ["helm", "template", "aisre", str(CHART), "-f", str(STAGING_VALUES)],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    docs = [d for d in yaml.safe_load_all(rendered) if d]
    cm = next(d for d in docs if d["kind"] == "ConfigMap")
    assert cm["data"]["AISRE_MAX_TOKENS_PER_INVESTIGATION"] == "60000"
    ing = next(d for d in docs if d["kind"] == "Ingress")
    paths = [p["path"] for r in ing["spec"]["rules"] for p in r["http"]["paths"]]
    assert "/metrics" not in paths and "/alerts/webhook" not in paths

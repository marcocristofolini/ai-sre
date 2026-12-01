"""Testes de múltiplas execuções (--runs N) no harness e observabilidade dos cenários de latência."""

import functools
import json

import pytest
import yaml

from aisre.harness import runner
from aisre.harness.runner import InjectionHandle, run_all
from aisre.harness.scenarios import SCENARIOS
from aisre.schemas import RCA, Evidence

TARGET = SCENARIOS[0]  # oom-kill


def _hit(scenario):
    return RCA(
        cause=scenario.expected_cause,
        confidence=0.85,
        evidence=[Evidence(kind="k8s", ref=scenario.expected_evidence_refs[0], summary="ok")],
    )


def _miss(_scenario):
    return RCA(cause=None, confidence=0.0, unknown=True)


def test_run_all_with_multiple_runs_investigates_n_times_per_injection():
    calls = {"inject": [], "settle": [], "cleanup": [], "investigate": []}
    outcomes = iter([_hit(TARGET), _miss(TARGET), _hit(TARGET)])

    def inject(s, k):
        calls["inject"].append(s.id)
        return InjectionHandle(scenario_id=s.id, kubeconfig=k)

    def investigate(s):
        calls["investigate"].append(s.id)
        return next(outcomes)

    board = run_all(
        investigate,
        "modelo-x",
        scenarios=[TARGET],
        kubeconfig="kc",
        inject=inject,
        settle=lambda s, k: calls["settle"].append(s.id),
        cleanup=lambda h: calls["cleanup"].append(h.scenario_id),
        enabled_tools={"kubernetes"},
        runs=3,
    )
    assert calls["inject"] == [TARGET.id]
    assert calls["settle"] == [TARGET.id]
    assert calls["cleanup"] == [TARGET.id]
    assert calls["investigate"] == [TARGET.id] * 3
    assert board.runs == 3
    assert (board.correct, board.total) == (2, 3)
    assert [r.run for r in board.scenarios] == [1, 2, 3]
    assert [r.correct for r in board.scenarios] == [True, False, True]


def test_run_all_does_not_multiply_not_measurable_scenarios():
    board = run_all(
        _miss,
        "modelo-x",
        kubeconfig="kc",
        inject=lambda s, k: InjectionHandle(scenario_id=s.id, kubeconfig=k),
        settle=lambda s, k: None,
        cleanup=lambda h: None,
        enabled_tools={"kubernetes"},
        runs=2,
    )
    measurable_count = sum(1 for s in SCENARIOS if "kubernetes" in s.required_tools())
    non_measurable_count = len(SCENARIOS) - measurable_count
    assert board.runs == 2
    assert board.total == measurable_count * 2
    assert board.not_measurable == non_measurable_count
    non_measured = [r for r in board.scenarios if not r.measurable]
    assert len(non_measured) == non_measurable_count
    assert all(r.run is None for r in non_measured)


def test_run_all_rejects_non_positive_runs():
    with pytest.raises(ValueError):
        run_all(_miss, "m", scenarios=[TARGET], settle=lambda s, k: None, runs=0)


@pytest.mark.parametrize(
    "argv_extra,env_val,expected_runs",
    [
        (["--runs", "3"], None, 3),
        (["--runs=2"], None, 2),
        ([], "3", 3),
        (["--runs", "2"], "5", 2),  # CLI tem precedência sobre variável de ambiente
    ],
)
def test_main_parses_runs_from_flag_or_env(monkeypatch, tmp_path, argv_extra, env_val, expected_runs):
    monkeypatch.setenv("KUBECONFIG", str(tmp_path / "kc"))
    monkeypatch.setenv("AISRE_KUBERNETES_ENABLED", "true")
    if env_val is not None:
        monkeypatch.setenv("AISRE_EVAL_RUNS", env_val)
    else:
        monkeypatch.delenv("AISRE_EVAL_RUNS", raising=False)
    monkeypatch.setattr(runner, "check_target_cluster", functools.partial(
        runner.check_target_cluster, context_of=lambda k: runner.KIND_CONTEXT
    ))
    monkeypatch.setattr(runner, "git_commit", lambda: "abc123")
    monkeypatch.setattr(
        runner,
        "run_all",
        functools.partial(
            run_all,
            scenarios=[TARGET],
            inject=lambda s, k: InjectionHandle(scenario_id=s.id, kubeconfig=k),
            settle=lambda s, k: None,
            cleanup=lambda h: None,
        ),
    )
    out = tmp_path / "sb.json"
    assert runner.main([str(out), *argv_extra]) == 0
    data = json.loads(out.read_text())
    assert data["runs"] == expected_runs
    assert data["total"] == expected_runs


@pytest.mark.parametrize("bad_argv,bad_env", [
    (["--runs", "0"], None),
    (["--runs", "-2"], None),
    (["--runs=abc"], None),
    (["--runs"], None),
    ([], "0"),
    ([], "abc"),
])
def test_main_rejects_invalid_runs(monkeypatch, tmp_path, capsys, bad_argv, bad_env):
    monkeypatch.setenv("KUBECONFIG", str(tmp_path / "kc"))
    if bad_env is not None:
        monkeypatch.setenv("AISRE_EVAL_RUNS", bad_env)
    else:
        monkeypatch.delenv("AISRE_EVAL_RUNS", raising=False)
    monkeypatch.setattr(runner, "check_target_cluster", functools.partial(
        runner.check_target_cluster, context_of=lambda k: runner.KIND_CONTEXT
    ))
    out = tmp_path / "sb.json"
    assert runner.main([str(out), *bad_argv]) == 2
    assert capsys.readouterr().err.strip()
    assert not out.exists()


@pytest.mark.parametrize("scenario_id", ["bad-deploy-latency", "latency-creep"])
def test_latency_manifests_expose_prometheus_metrics_and_generate_traffic(scenario_id):
    text = (runner.MANIFESTS_DIR / f"{scenario_id}.yaml").read_text(encoding="utf-8")
    docs = [d for d in yaml.safe_load_all(text) if d]
    dep = next(d for d in docs if d["kind"] == "Deployment")
    annotations = dep["spec"]["template"]["metadata"].get("annotations", {})
    assert annotations.get("prometheus.io/scrape") == "true"
    assert annotations.get("prometheus.io/port") == "8080"
    assert annotations.get("prometheus.io/path") == "/metrics"
    assert "http_request_duration_seconds_bucket" in text
    assert "http_request_duration_seconds_sum" in text
    assert "http_request_duration_seconds_count" in text
    assert "/metrics" in text
    assert "urllib.request" in text or "urlopen" in text


def test_kps_values_scrapes_annotated_pods():
    values = yaml.safe_load(
        (runner.REPO_ROOT / "harness" / "full" / "kube-prometheus-stack-values.yaml").read_text(encoding="utf-8")
    )
    configs = values["prometheus"]["prometheusSpec"].get("additionalScrapeConfigs", [])
    assert configs, "kube-prometheus-stack precisa raspar pods com prometheus.io/scrape=true"
    job_text = yaml.safe_dump(configs)
    assert "prometheus_io_scrape" in job_text
    assert "kubernetes_namespace" in job_text

"""Métricas Prometheus por instância da aplicação (sem estado global, sem dependências extras)."""

from __future__ import annotations

import threading
from collections import Counter

DURATION_BUCKETS = (0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0, 120.0, 300.0)
OUTCOMES = ("rca", "unknown", "failed", "token_budget_exceeded")


def _esc(value: str) -> str:
    return value.replace("\\", "\\\\").replace("\n", "\\n").replace('"', '\\"')


class Metrics:
    """Registro de métricas em memória para exposição em `GET /metrics`."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._outcomes: Counter[str] = Counter()
        self._tokens: Counter[tuple[str, str, str]] = Counter()
        self._dur_buckets = [0] * (len(DURATION_BUCKETS) + 1)
        self._dur_sum = 0.0
        self._dur_count = 0
        self._in_flight = 0

    def inc_in_flight(self, delta: int) -> None:
        with self._lock:
            self._in_flight = max(0, self._in_flight + delta)

    def observe_investigation(self, outcome: str, duration_seconds: float) -> None:
        dur = max(0.0, duration_seconds)
        with self._lock:
            self._outcomes[outcome] += 1
            self._dur_sum += dur
            self._dur_count += 1
            for i, bound in enumerate(DURATION_BUCKETS):
                if dur <= bound:
                    self._dur_buckets[i] += 1
            self._dur_buckets[-1] += 1

    def add_tokens(self, provider: str, model: str, input_tokens: int, output_tokens: int) -> None:
        prov = provider or "unknown"
        mod = model or "unknown"
        with self._lock:
            if input_tokens > 0:
                self._tokens[(prov, mod, "input")] += input_tokens
            if output_tokens > 0:
                self._tokens[(prov, mod, "output")] += output_tokens

    def render(self, *, pending: int = 0) -> str:
        with self._lock:
            outcomes = dict(self._outcomes)
            tokens = dict(self._tokens)
            buckets = list(self._dur_buckets)
            dur_sum = self._dur_sum
            dur_count = self._dur_count
            in_flight = self._in_flight

        lines = [
            "# HELP aisre_investigations_total Total de investigacoes por desfecho.",
            "# TYPE aisre_investigations_total counter",
        ]
        for outcome in OUTCOMES:
            lines.append(f'aisre_investigations_total{{outcome="{outcome}"}} {outcomes.get(outcome, 0)}')

        lines += [
            "# HELP aisre_investigation_duration_seconds Duracao das investigacoes em segundos.",
            "# TYPE aisre_investigation_duration_seconds histogram",
        ]
        for bound, count in zip(DURATION_BUCKETS, buckets, strict=False):
            lines.append(f'aisre_investigation_duration_seconds_bucket{{le="{bound}"}} {count}')
        lines.append(f'aisre_investigation_duration_seconds_bucket{{le="+Inf"}} {buckets[-1]}')
        lines.append(f"aisre_investigation_duration_seconds_sum {dur_sum:.6f}")
        lines.append(f"aisre_investigation_duration_seconds_count {dur_count}")

        lines += [
            "# HELP aisre_investigations_pending Investigacoes na fila ou em execucao.",
            "# TYPE aisre_investigations_pending gauge",
            f"aisre_investigations_pending {max(0, pending)}",
            "# HELP aisre_investigations_in_flight Investigacoes em execucao no momento.",
            "# TYPE aisre_investigations_in_flight gauge",
            f"aisre_investigations_in_flight {in_flight}",
            "# HELP aisre_llm_tokens_total Total de tokens consumidos pelo LLM.",
            "# TYPE aisre_llm_tokens_total counter",
        ]
        for (prov, mod, direction), total in sorted(tokens.items()):
            lines.append(
                f'aisre_llm_tokens_total{{provider="{_esc(prov)}",model="{_esc(mod)}",direction="{direction}"}} {total}'
            )
        return "\n".join(lines) + "\n"

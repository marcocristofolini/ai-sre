"""Testes da Issue #6: captura de usage nos provedores LLM e teto de tokens por investigação."""

import asyncio
import json
from datetime import UTC, datetime

import httpx
import pytest

from aisre.agent.loop import Alert, investigate
from aisre.config import Settings
from aisre.llm.anthropic_provider import AnthropicProvider
from aisre.llm.base import LLMResponse, TokenUsage, ToolCall
from aisre.llm.local_provider import LocalProvider
from aisre.tools.base import ToolResult


class _EchoTool:
    name = "kubernetes"
    schema = {"type": "object", "required": ["kind"]}

    async def call(self, args: dict) -> ToolResult:
        return ToolResult(ok=True, data='{"pods": []}', error=None, ref="k8s:pods")


class _BudgetLLM:
    name = "fake"
    is_external = False

    def __init__(self, responses: list[LLMResponse]) -> None:
        self._responses = list(responses)
        self.calls = 0

    async def complete(self, messages, tools) -> LLMResponse:
        self.calls += 1
        return self._responses.pop(0)


def _alert() -> Alert:
    return Alert(name="HighLatency", labels={"namespace": "staging"}, fired_at=datetime(2026, 12, 1, tzinfo=UTC))


def test_local_provider_parses_openai_usage_and_handles_missing_usage():
    def handler_with_usage(req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": "ok"}}],
                "usage": {"prompt_tokens": 120, "completion_tokens": 45, "total_tokens": 165},
            },
        )

    p1 = LocalProvider("http://127.0.0.1:11434", "llama3", transport=httpx.MockTransport(handler_with_usage))
    r1 = asyncio.run(p1.complete([], []))
    assert r1.usage == TokenUsage(input_tokens=120, output_tokens=45)
    assert r1.usage.total_tokens == 165

    def handler_no_usage(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

    p2 = LocalProvider("http://127.0.0.1:11434", "llama3", transport=httpx.MockTransport(handler_no_usage))
    r2 = asyncio.run(p2.complete([], []))
    assert r2.usage is None


def test_anthropic_provider_parses_usage():
    class _Block:
        type = "text"
        text = "ok"

    class _Usage:
        input_tokens = 200
        output_tokens = 80

    class _Resp:
        content = [_Block()]
        usage = _Usage()

    class _Messages:
        async def create(self, **kwargs):
            return _Resp()

    class _Client:
        messages = _Messages()

    provider = AnthropicProvider("sk-test", "claude-test")
    provider._client = _Client()
    res = asyncio.run(provider.complete([], []))
    assert res.usage == TokenUsage(input_tokens=200, output_tokens=80)
    assert res.usage.total_tokens == 280


def test_investigate_stops_with_unknown_when_token_budget_exceeded_preserving_evidence():
    llm = _BudgetLLM([
        LLMResponse(
            text=None,
            tool_calls=[ToolCall(id="1", name="kubernetes", args={"kind": "pods"})],
            usage=TokenUsage(input_tokens=40, output_tokens=20),  # 60
        ),
        LLMResponse(
            text=None,
            tool_calls=[ToolCall(id="2", name="kubernetes", args={"kind": "pods"})],
            usage=TokenUsage(input_tokens=50, output_tokens=20),  # 130 >= 100 -> corta aqui
        ),
        LLMResponse(
            text=None,
            tool_calls=[ToolCall(id="3", name="finalizar", args={
                "cause": "nunca deveria chegar aqui",
                "confidence": 0.9,
                "evidence": [{"id": "E1", "summary": "x"}],
            })],
            usage=TokenUsage(input_tokens=10, output_tokens=10),
        ),
    ])
    seen_usage: list[TokenUsage] = []
    rca = asyncio.run(
        investigate(
            _alert(),
            [_EchoTool()],
            llm,
            max_tokens=100,
            on_usage=seen_usage.append,
        )
    )
    assert llm.calls == 2
    assert rca.unknown is True and rca.cause is None
    assert [e.ref for e in rca.evidence] == ["k8s:pods"]
    assert sum(u.total_tokens for u in seen_usage) == 130


def test_investigate_allows_unlimited_when_max_tokens_is_zero():
    llm = _BudgetLLM([
        LLMResponse(
            text=None,
            tool_calls=[ToolCall(id="1", name="kubernetes", args={"kind": "pods"})],
            usage=TokenUsage(input_tokens=5000, output_tokens=5000),
        ),
        LLMResponse(
            text=None,
            tool_calls=[ToolCall(id="2", name="finalizar", args={
                "cause": "OOMKilled",
                "confidence": 0.6,
                "evidence": [{"id": "E1", "summary": "pod morto"}],
            })],
            usage=TokenUsage(input_tokens=5000, output_tokens=5000),
        ),
    ])
    rca = asyncio.run(investigate(_alert(), [_EchoTool()], llm, max_tokens=0))
    assert rca.unknown is False and rca.cause == "OOMKilled"


def test_settings_accepts_max_tokens_per_investigation():
    s = Settings(_env_file=None, max_tokens_per_investigation=60000)
    assert s.max_tokens_per_investigation == 60000
    with pytest.raises(ValueError):
        Settings(_env_file=None, max_tokens_per_investigation=-1)

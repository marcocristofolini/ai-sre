# AI SRE

🇧🇷 Português · 🇺🇸 [English](README.en.md)

**Análise de causa raiz (RCA) de incidentes de Kubernetes com evidências verificáveis.**

O AI SRE recebe alertas do Alertmanager (ou do detector preditivo interno), investiga o cluster usando ferramentas **somente leitura** (Kubernetes, Prometheus, Loki e GitHub) guiadas por um LLM próprio e entrega um RCA que cita apenas as evidências consultadas — ou responde honestamente **"não sei"**.

> **v1 é 100% somente leitura:** o produto apenas *sugere* comandos e *registra* a aprovação humana (dashboard ou Slack). Nenhuma ação é executada no cluster.

![Dashboard de Incidentes — AI SRE (dados sintéticos de demonstração)](docs/screenshots/02-incidentes.png)

---

## Sumário

- [Estado atual (leia antes de usar)](#estado-atual-leia-antes-de-usar)
- [Arquitetura](#arquitetura)
- [Dashboard (screenshots)](#dashboard-screenshots)
- [Princípios de segurança](#princípios-de-segurança)
- [Quickstart e desenvolvimento](#quickstart-e-desenvolvimento)
- [Memória de incidentes e runbooks](#memória-de-incidentes-e-runbooks)
- [Placar sintético (`make eval`)](#placar-sintético-make-eval)
- [Resultados medidos (preliminares)](#resultados-medidos-preliminares)
- [Instalação no Kubernetes (Helm)](#instalação-no-kubernetes-helm)
- [CI e Releases](#ci-e-releases)
- [Pendências e Contribuindo](#pendências)

---

## Estado atual (leia antes de usar)

- **Verificado até aqui:**
  - Suíte completa de testes Python (`pytest tests -W error`), frontend React (`npm --prefix web test` e build) e validação do chart (`helm lint`, `helm template` e `tests/deploy`).
  - CI no GitHub Actions: Python 3.12/3.13, Node 22, Helm e testes de integração contra Postgres + `pgvector/pgvector:0.8.0-pg17` (`tests/test_db_postgres.py`).
  - Instalação do chart (`helm install`) em cluster `kind` (`v0.1.1`) e execução do harness (`make eval` e `make eval-full`) contra `kind` real em Docker.
- **Ainda NÃO verificado:** cluster tipo produção com Ingress/TLS, Slack real (assinatura HMAC e botão de aprovação), módulo preditivo contra Prometheus em produção e primeiro usuário real.
- **Precisão: só uma medição preliminar e ruidosa** (veja [Resultados medidos](#resultados-medidos-preliminares)). O placar mede cenários sintéticos de falha injetada, não produção. Sem ferramentas de métricas/logs (`make eval`), cenários que exigem Prometheus, Loki ou GitHub saem do total como `"não medível neste ambiente"`.
- **Licença: Apache-2.0** (veja [LICENSE](LICENSE) e [NOTICE](NOTICE); copyright 2026 Marco Fabricio Cristofolini).

---

## Arquitetura

Mapa do sistema gerado pelo **Archify** (adapta-se automaticamente ao tema claro/escuro do GitHub):

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-archify-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/architecture-archify-light.png" />
  <img alt="Mapa do sistema AI SRE (Archify)" src="docs/architecture-archify-light.png" />
</picture>

<details>
<summary>Ver diagrama de fluxo em Mermaid (versão textual)</summary>

```mermaid
flowchart TD
    AM["Alertmanager / Prometheus<br/>alerta"] -->|"POST /alerts/webhook<br/>Authorization: Bearer"| Q["Dedupe + fila de investigação"]
    subgraph PRED["Ramo preditivo"]
        PM["Prometheus<br/>séries por workload"] --> IF["Isolation Forest<br/>por workload"]
        IF -->|"estado ativo e score > limiar"| SCH["Agendador"]
    end
    SCH -->|"abre investigação"| Q
    Q --> AG
    subgraph AG["Loop do agente"]
        LLM["Provedor LLM<br/>gate de consentimento + redação"]
        TOOLS["Ferramentas somente leitura<br/>Kubernetes, Prometheus, Loki, GitHub"]
        MEM["Memória de incidentes + Runbooks<br/>contexto NÃO confiável"]
        LLM <--> TOOLS
        MEM --> LLM
    end
    AG --> VAL["Validação do RCA<br/>ids de evidência, teto de confiança, 'não sei'"]
    VAL --> ST[("Store<br/>Postgres + pgvector")]
    ST --> SL["Slack<br/>botão Aprovar só registra"]
    ST --> DASH["Dashboard React<br/>Incidentes, Risco, Precisão, Integrações"]
    subgraph HAR["Harness (make eval)"]
        K["Cluster kind"] --> F["Falhas injetadas"] --> G["Investigação + correção"] --> SB["eval/scoreboard.json"]
    end
    G -.->|"mesmo loop"| AG
    SB --> DASH
```

</details>

### Como funciona, passo a passo

1. **Ingestão:** o Alertmanager (ou o agendador preditivo) abre um incidente via `POST /alerts/webhook` (`Authorization: Bearer`). Alertas repetidos dentro da janela de deduplicação reaproveitam o incidente e a fila de investigações é limitada.
2. **Investigação:** o agente executa até 12 passos chamando ferramentas **somente leitura** (Kubernetes, Prometheus, Loki, GitHub). Todo texto enviado ao LLM passa pelo gate de consentimento (`AISRE_LLM_EXTERNAL_CONSENT=false` por padrão) e pela redação de segredos.
3. **Validação:** apenas `id`s de evidências realmente retornadas com sucesso podem ser citados; referências inventadas são descartadas; uma única evidência impõe teto de confiança (`0.6`); sem evidência suficiente o resultado é `"não sei"`.
4. **Persistência e entrega:** o RCA é salvo no Postgres + `pgvector` (ou em memória sem `AISRE_DATABASE_URL`) e exibido no dashboard React e no Slack. O botão **Aprovar** apenas registra a aprovação humana.
5. **Ramo preditivo:** um Isolation Forest por workload aprende a linha de base no Prometheus (`aprendendo` → `ativo`) e dispara uma investigação quando o score ultrapassa o limiar configurado.

### Mapa de componentes

| Caminho | Responsabilidade |
|---|---|
| `src/aisre/api/` | FastAPI: webhook, incidentes, risco, placar, integrações, Slack, login; serve `web/dist` |
| `src/aisre/agent/` | Laço de investigação, validação de evidências e prompts |
| `src/aisre/llm/` | Provedores (Anthropic e compatível com OpenAI/local), gate de consentimento e redação |
| `src/aisre/tools/` | Ferramentas somente leitura: Kubernetes, Prometheus, Loki e GitHub |
| `src/aisre/predict/` | Detector Isolation Forest, agendador e integração com o ciclo de vida do app |
| `src/aisre/db.py`, `db_postgres.py`, `memory.py`, `runbooks.py`, `migrations/` | Store (memória / Postgres + pgvector), memória de incidentes e runbooks Markdown |
| `src/aisre/slack.py` | Publicação no Slack e registro de aprovação com verificação HMAC |
| `src/aisre/harness/`, `harness/`, `eval/` | Cenários sintéticos, corretor, manifestos `kind` e `eval/scoreboard.json` |
| `web/` | Dashboard React (Incidentes, Risco, Precisão, Integrações) |
| `deploy/helm/aisre/` | Chart Helm (Deployment, Postgres+pgvector, RBAC RO, Ingress, NetworkPolicy) |
| `scripts/demo_server.py` | Servidor de demonstração local com dados sintéticos |

---

## Dashboard (screenshots)

Dashboard real (React, servido pela API), capturado com **dados de demonstração** sintéticos de [`scripts/demo_server.py`](scripts/demo_server.py) (`.venv/bin/python scripts/demo_server.py`, com `web/dist` construído). Nenhum número de precisão é fabricado: a página Precisão mostra o estado `"Sem medição ainda"`.

| | |
|---|---|
| ![Login](docs/screenshots/01-login.png) <br> **Login local** — autenticação por sessão e aviso de modo somente leitura | ![Incidentes](docs/screenshots/02-incidentes.png) <br> **Incidentes** — resumo real por status, filtros rápidos e confiança por incidente |
| ![RCA com evidências](docs/screenshots/03-incidente-rca.png) <br> **Detalhe do RCA** — causa provável, evidências expansíveis, runbooks oferecidos, comando com botão Copiar, aviso de IA e botão Aprovar (só registra) | ![Não sei](docs/screenshots/04-incidente-nao-sei.png) <br> **Honestidade ("Não sei")** — recusa palpite sem evidência suficiente e exibe o que foi coletado |
| ![Risco](docs/screenshots/05-risco.png) <br> **Risco preditivo** — workloads monitorados (`ativo` vs `aprendendo`) e barra de score vs limiar | ![Precisão](docs/screenshots/06-precisao.png) <br> **Precisão** — estado honesto `"Sem medição ainda"` quando não há placar carregado |
| ![Integrações](docs/screenshots/07-integracoes.png) <br> **Integrações** — status de cada conector sem nunca exibir segredos | |

---

## Princípios de segurança

- **Somente leitura:** o `ClusterRole` do chart concede apenas `get`, `list` e `watch` em `pods`, `nodes` e `events`; sem acesso a `secrets` nem verbos de escrita.
- **Webhook protegido:** `/alerts/webhook` exige `Authorization: Bearer <AISRE_WEBHOOK_TOKEN>`; sem token configurado falha fechado (`503`). `AISRE_WEBHOOK_ALLOW_UNAUTHENTICATED=true` existe apenas para desenvolvimento.
- **Consentimento e redação:** `AISRE_LLM_EXTERNAL_CONSENT` é `false` por padrão; endpoints "locais" fora de rede privada são tratados como externos; todo texto enviado ao LLM passa por redação de segredos.
- **Dados não confiáveis delimitados:** rótulos de alertas, saídas de ferramentas, memória de incidentes e runbooks chegam delimitados como dado, nunca como instrução.
- **Aprovação sem execução:** dashboard e Slack sinalizam comandos gerados por IA e destacam comandos fora de `kubectl get/describe/logs/top`. Nenhum segredo tem valor padrão. Veja [SECURITY.md](SECURITY.md).

---

## Quickstart e desenvolvimento

### Quickstart em `kind` (~5 minutos)

Guia passo a passo verificado: [docs/quickstart.md](docs/quickstart.md).

### Ambiente local de desenvolvimento

```bash
python3.12 -m venv .venv && .venv/bin/pip install -e '.[dev]'
.venv/bin/python -m pytest tests -W error -q          # testes Python (avisos viram erro)
npm --prefix web ci && npm --prefix web test           # testes do dashboard
npm --prefix web run build                             # gera web/dist (servido pela API)
```

Para explorar o dashboard localmente com dados sintéticos (sem cluster e sem LLM):

```bash
.venv/bin/python scripts/demo_server.py                # http://127.0.0.1:8765 (admin / demo-aisre-nao-e-segredo)
```

Para rodar a API real localmente (sem `AISRE_DATABASE_URL`, os incidentes ficam em memória; todas as variáveis ficam em `src/aisre/config.py` com prefixo `AISRE_`):

```bash
export AISRE_ADMIN_PASSWORD_HASH="$(.venv/bin/python -m aisre.auth hash)"
export AISRE_SESSION_SECRET="$(.venv/bin/python -m aisre.auth secret)"
export AISRE_WEBHOOK_TOKEN="$(.venv/bin/python -m aisre.auth secret)"
export AISRE_SESSION_COOKIE_SECURE=false               # só em http://localhost
export AISRE_LLM_PROVIDER=local AISRE_LLM_BASE_URL=http://localhost:11434 AISRE_LLM_MODEL=llama3.1
.venv/bin/uvicorn aisre.api.main:create_app --factory --port 8000

curl -X POST http://localhost:8000/alerts/webhook \
  -H "Authorization: Bearer $AISRE_WEBHOOK_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"alerts":[{"status":"firing","labels":{"alertname":"Teste","namespace":"default"},"startsAt":"2026-01-01T00:00:00Z"}]}'
```

---

## Memória de incidentes e runbooks

- **Memória de incidentes (`AISRE_MEMORY_TOP_K`, padrão `3`; `0` desativa):** RCAs conclusivos são salvos com embedding local determinístico (hashing de tokens, sem rede; `pgvector` no Postgres). Cada investigação recebe os incidentes anteriores mais parecidos como contexto **não confiável** e sem id citável (nunca é evidência, não eleva a confiança nem dispensa o `"não sei"`). O embedding atual é lexical (não semântico) e notas de resolução humana ainda não são armazenadas.
- **Runbooks do operador (`AISRE_RUNBOOKS_DIR`; Helm `runbooks.configMap`):** roteiros Markdown selecionados por alerta/rótulos (`AISRE_RUNBOOKS_TOP_K`, padrão `2`) vão ao agente como contexto **não confiável**, sem id citável. Veja [docs/runbooks.md](docs/runbooks.md) e [examples/runbooks/](examples/runbooks/). O ganho de precisão dos runbooks ainda não foi medido no harness.

---

## Placar sintético (`make eval`)

```bash
make eval                                      # cluster kind aisre-eval, injeta falhas, gera eval/scoreboard.json e limpa
AISRE_EVAL_AGENT=1 make eval                   # usa o agente real (provedor e ferramentas via AISRE_*)
AISRE_EVAL_AGENT=1 AISRE_EVAL_RUNS=3 make eval # repete a investigação N vezes por cenário medível (também via --runs N)
```

Requer `kind`, `kubectl` e Docker. O harness recusa `KUBECONFIG` vazio e qualquer contexto diferente de `kind-aisre-eval` (`--allow-non-kind` apenas se intencional). Cada cenário registra `diag:` em `stderr` com causa, confiança e status `"não sei"`.

Perfil completo `make eval-full` (`harness/eval-full.sh`, valores em `harness/full/`): sobe `kube-prometheus-stack`, Loki e Promtail no cluster `kind`, habilitando as ferramentas `prometheus` e `loki` (exige `helm`, rede e `KPS_CHART_VERSION`, `LOKI_CHART_VERSION` e `PROMTAIL_CHART_VERSION`). Os cenários de latência expõem `/metrics` (`http_request_duration_seconds_*`) raspados automaticamente pelo Prometheus do perfil `eval-full`.

---

## Resultados medidos (preliminares)

Medições feitas em **2026-11-24**, `kind` + Docker no WSL, commit `5ac3a57`. **Não são uma acurácia do produto:** 7 cenários sintéticos, 1 execução por cenário e alta variância entre execuções do mesmo modelo.

| Execução | Ferramentas | Modelo | Acertos |
|---|---|---|---|
| `make eval` (baseline) | kubernetes | nenhum ("desconhecido") | 0 de 4 |
| `make eval` | kubernetes | `qwen2.5:7b` (Ollama, CPU) | 1 de 4 |
| `make eval-full` | kubernetes, prometheus, loki | `qwen2.5:7b` (Ollama, CPU) | 0 de 7 (timeouts do provedor) |
| `make eval-full` | kubernetes, prometheus, loki | `nvidia/nemotron-3.5-super-vl-120b-a12b` | 1 de 7, depois 3 de 7 |

Na última execução (3 de 7): acertou `oom-kill`, `crashloop-bad-config` e `dns-failure`; errou `memory-leak-gradual` (apontou apenas o sintoma OOM), `node-disk-pressure` (respondeu esgotamento de `ephemeral-storage` com eviction — provável falso negativo dos sinônimos, mantidos sem ajuste para não adequar a nota ao resultado) e `bad-deploy-latency` / `latency-creep` (respondeu `"não sei"` porque, naquela versão, os manifestos não geravam tráfego nem expunham `/metrics` para o Prometheus — já corrigido nos manifestos e na raspagem do `eval-full`, aguardando nova bateria com `AISRE_EVAL_RUNS`).

---

## Instalação no Kubernetes (Helm)

- Documentação completa do chart (Secrets, Alertmanager com token Bearer, Ingress sem expor `/alerts/webhook`, NetworkPolicy, Postgres interno ou externo): [deploy/helm/aisre/README.md](deploy/helm/aisre/README.md).
- **Imagens por digest:** o [Dockerfile](Dockerfile) usa `node:22-slim` e `python:3.12-slim` por tag; para fixar por digest SHA-256, rode `docker buildx imagetools inspect <imagem>` e use `FROM <imagem>@sha256:<digest>` (idem `postgres.image` no chart).

---

## CI e Releases

- **CI (`.github/workflows/ci.yml`):** verificado no GitHub Actions com `permissions: contents: read` e sem segredos. Executa Python 3.12/3.13 (`pytest -W error`), Node 22 (`npm ci`, `test`, `build`), `helm lint` / `helm template` / `pytest tests/deploy` e testes de integração contra Postgres + `pgvector/pgvector:0.8.0-pg17` (`tests/test_db_postgres.py`).
- **Releases (`.github/workflows/release.yml`):** ao empurrar uma tag `vX.Y.Z`, valida alinhamento de versão (`pyproject.toml`, `Chart.yaml` e tag), executa o CI completo e publica `ghcr.io/marcocristofolini/ai-sre:X.Y.Z` (sem `latest`) e `oci://ghcr.io/marcocristofolini/charts/aisre` (versão `X.Y.Z`). Pacotes novos do GHCR nascem privados.

---

## Pendências

Precisam de infraestrutura real (ainda não verificado):

- Nova bateria do placar sintético com repetições (`AISRE_EVAL_RUNS=3` ou `--runs N`) após a correção dos cenários de latência, mais cenários e um modelo maior de produção.
- Instalação do chart em cluster tipo produção com Ingress/TLS (`helm install` básico já foi verificado em `kind`).
- Slack real (assinatura HMAC, botão de aprovação, `slack.enabled` + Interactivity) e módulo preditivo contra Prometheus real.
- Primeiro usuário real em ambiente de staging/produção.

---

## Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [CHANGELOG.md](CHANGELOG.md) e [SECURITY.md](SECURITY.md).

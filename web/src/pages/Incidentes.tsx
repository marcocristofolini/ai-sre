import { useState } from "react";
import { api, ApiError, type Evidence, type IncidentDetail } from "../api";
import { Async, ConfidenceBadge, formatDate } from "../components";
import { S } from "../strings.pt";
import { useApi } from "../useApi";

type Filter = "todos" | "investigating" | "done" | "failed";

export function IncidentList() {
  const state = useApi(api.incidents, [], 10_000);
  const [filter, setFilter] = useState<Filter>("todos");

  return (
    <section className="page-section">
      <header className="page-head">
        <div className="page-head-title">
          <h1>{S.incidentes.titulo}</h1>
        </div>
        <button className="btn-sm" onClick={state.reload}>
          {S.incidentes.atualizar}
        </button>
      </header>
      <Async state={state}>
        {(items) => {
          if (items.length === 0) {
            return <p className="empty-state">{S.incidentes.vazio}</p>;
          }
          const investigatingCount = items.filter((i) => i.status === "investigating").length;
          const doneCount = items.filter((i) => i.status === "done" && !i.rca?.unknown).length;
          const attentionCount = items.filter((i) => i.status === "failed" || i.rca?.unknown).length;
          const visible = filter === "todos" ? items : items.filter((i) => i.status === filter);

          return (
            <>
              <div className="stats-strip">
                <div className="stat-card">
                  <span className="stat-label">{S.incidentes.resumo.total}</span>
                  <span className="stat-value">{items.length}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-label">{S.incidentes.resumo.investigando}</span>
                  <span className="stat-value">{investigatingCount}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-label">{S.incidentes.resumo.prontos}</span>
                  <span className="stat-value stat-value--ok">{doneCount}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-label">{S.incidentes.resumo.atencao}</span>
                  <span className={`stat-value${attentionCount > 0 ? " stat-value--warn" : ""}`}>{attentionCount}</span>
                </div>
              </div>

              <div className="filter-bar" role="group" aria-label="Filtrar incidentes">
                {(["todos", "investigating", "done", "failed"] as Filter[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className="filter-btn"
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {S.incidentes.filtros[key]}
                  </button>
                ))}
              </div>

              {visible.length === 0 ? (
                <p className="empty-state">{S.incidentes.vazioFiltro}</p>
              ) : (
                <ul className="list">
                  {visible.map((inc) => (
                    <li key={inc.id} className="card incident-item">
                      <div className="incident-row">
                        <a className="incident-link" href={`#/incidentes/${inc.id}`}>
                          <span className="incident-id">#{inc.id}</span>
                          <span>{inc.alert_name}</span>
                        </a>
                        <span className={`status status-${inc.status}`}>
                          {S.incidentes.status[inc.status] ?? inc.status}
                        </span>
                        {inc.rca &&
                          (inc.rca.unknown ? (
                            <span className="badge badge-baixa">{S.incidentes.naoSeiResumo}</span>
                          ) : (
                            <ConfidenceBadge confidence={inc.rca.confidence} />
                          ))}
                        <span className="muted num">{formatDate(inc.fired_at)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Async>
    </section>
  );
}

function EvidenceList({ items }: { items: Evidence[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (items.length === 0) return <p className="muted">{S.incidente.semEvidencias}</p>;
  return (
    <ul className="evidence">
      {items.map((ev, i) => (
        <li key={`${ev.ref}-${i}`} className="evidence-item">
          <button
            type="button"
            className="ref"
            aria-expanded={open === i}
            onClick={() => setOpen(open === i ? null : i)}
          >
            <span className="ref-main">
              [{S.incidente.tipoEvidencia[ev.kind] ?? ev.kind}] {ev.ref}
            </span>
            <svg className="ref-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M5.5 7.75 10 12.25l4.5-4.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {open === i && <p className="evidence-summary">{ev.summary}</p>}
        </li>
      ))}
    </ul>
  );
}

function Approve({ inc, onDone }: { inc: IncidentDetail; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rca = inc.rca!;
  const command = rca.suggested_command!;
  // O botão só existe para RCA conhecido, com comando, e que o servidor marcou como aprovável
  // (comando exibível por inteiro). O comando aprovado é sempre o do RCA salvo no servidor.
  const canApprove = inc.approvable && !rca.unknown && inc.approvals.length === 0;

  async function approve() {
    setBusy(true);
    setError(null);
    try {
      await api.approve(inc.id);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError && err.detail ? err.detail : S.incidente.erroAprovar);
    } finally {
      setBusy(false);
    }
  }

  function copyCommand() {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(command).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div className="card">
      <h2>{S.incidente.comando}</h2>
      <div className="command-box">
        <div className="command-bar">
          <span>shell</span>
          <button type="button" className="btn-copy" onClick={copyCommand}>
            {copied ? S.incidente.copiado : S.incidente.copiar}
          </button>
        </div>
        <pre className="command">{command}</pre>
      </div>
      <p className="warning" role="note">
        {S.incidente.comandoGeradoPorIa}
      </p>
      {!inc.command_read_only && <p className="warning warning--danger">{S.incidente.comandoForaListaLeitura}</p>}
      <p className="muted">{S.incidente.comandoNaoExecutado}</p>
      {!inc.approvable && (
        <p className="muted">
          {(inc.approval_blocked_reason && S.incidente.comandoNaoAprovavel[inc.approval_blocked_reason]) ||
            S.incidente.comandoNaoExibivel}
        </p>
      )}
      {inc.approvals.length > 0 && (
        <div className="ok-box">
          <p className="ok" style={{ margin: "0 0 6px" }}>
            {S.incidente.nadaExecutado}
          </p>
          <ul className="simple-list" style={{ marginBottom: 0 }}>
            {inc.approvals.map((a) => (
              <li key={a.user_id}>{S.incidente.aprovadoPor(a.user_id)}</li>
            ))}
          </ul>
        </div>
      )}
      {canApprove && (
        <div className="action-row">
          <button className="primary" onClick={approve} disabled={busy}>
            {busy ? S.incidente.aprovando : S.incidente.aprovar}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}

export function IncidentView({ id }: { id: number }) {
  const state = useApi(() => api.incident(id), [id], 5_000);
  return (
    <section className="page-section">
      <div>
        <a className="back-link" href="#/incidentes">
          {S.incidente.voltar}
        </a>
      </div>
      <Async state={state}>
        {(inc) => {
          const rca = inc.rca;
          return (
            <>
              <header className="page-head">
                <div className="page-head-title">
                  <h1>{S.incidente.titulo(inc.id)}</h1>
                  <p className="page-subtitle">
                    {S.incidente.alerta}: <strong>{inc.alert_name}</strong> · {S.incidente.disparadoEm}{" "}
                    <span className="num">{formatDate(inc.fired_at)}</span>
                  </p>
                </div>
                <div className="page-head-meta">
                  <span className={`status status-${inc.status}`}>
                    {S.incidentes.status[inc.status] ?? inc.status}
                  </span>
                  {rca && <ConfidenceBadge confidence={rca.confidence} />}
                </div>
              </header>

              {Object.keys(inc.labels).length > 0 && (
                <div className="card">
                  <h2>{S.incidente.rotulos}</h2>
                  <div className="chip-list">
                    {Object.entries(inc.labels).map(([k, v]) => (
                      <span key={k} className="chip">
                        {`${k}=${v}`}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {inc.status === "failed" && (
                <div className="card card--error">
                  <h2>{S.incidente.falha}</h2>
                  <p style={{ margin: 0 }}>{inc.error}</p>
                </div>
              )}

              {inc.status !== "failed" && !rca && <p className="empty-state">{S.incidente.semRca}</p>}

              {rca && (
                <>
                  <div className={`card ${rca.unknown || rca.cause === null ? "card--unknown" : "card--cause"}`}>
                    {rca.unknown || rca.cause === null ? (
                      <>
                        <h2>{S.incidente.naoSei}</h2>
                        <p className="muted" style={{ margin: 0 }}>
                          {S.incidente.naoSeiExplicacao}
                        </p>
                      </>
                    ) : (
                      <>
                        <h2>{S.incidente.causa}</h2>
                        <p className="cause">{rca.cause}</p>
                      </>
                    )}
                  </div>

                  <div className="card">
                    <h2>{rca.unknown ? S.incidente.evidenciasColetadas : S.incidente.evidencias}</h2>
                    <EvidenceList items={rca.evidence} />
                  </div>

                  {rca.runbooks && rca.runbooks.length > 0 && (
                    <div className="card">
                      <h2>{S.incidente.runbooks}</h2>
                      <ul className="simple-list">
                        {rca.runbooks.map((name) => (
                          <li key={name} className="mono">
                            {name}
                          </li>
                        ))}
                      </ul>
                      <p className="muted" style={{ margin: 0 }}>
                        {S.incidente.runbooksAviso}
                      </p>
                    </div>
                  )}

                  {!rca.unknown && rca.suggested_command && <Approve inc={inc} onDone={state.reload} />}
                </>
              )}
            </>
          );
        }}
      </Async>
    </section>
  );
}

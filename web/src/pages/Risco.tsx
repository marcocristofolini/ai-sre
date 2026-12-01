import { api } from "../api";
import { Async, formatScore } from "../components";
import { S } from "../strings.pt";
import { useApi } from "../useApi";

export function Risco() {
  const state = useApi(api.risk, [], 15_000);
  return (
    <section className="page-section">
      <header className="page-head">
        <div className="page-head-title">
          <h1>{S.risco.titulo}</h1>
          <p className="page-subtitle">{S.risco.descricao}</p>
        </div>
      </header>
      <Async state={state}>
        {(rows) => {
          if (rows.length === 0) {
            return <p className="empty-state">{S.risco.vazio}</p>;
          }
          const activeCount = rows.filter((r) => r.state === "ativo").length;
          const hotCount = rows.filter((r) => r.state === "ativo" && r.score > r.threshold).length;
          return (
            <>
              <div className="stats-strip">
                <div className="stat-card">
                  <span className="stat-label">{S.risco.workload}</span>
                  <span className="stat-value">{rows.length}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-label">{S.risco.estado.ativo}</span>
                  <span className="stat-value stat-value--ok">{activeCount}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-label">{S.risco.acima}</span>
                  <span className={`stat-value${hotCount > 0 ? " stat-value--err" : ""}`}>{hotCount}</span>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{S.risco.workload}</th>
                      <th>{S.risco.estadoCol}</th>
                      <th>{S.risco.scoreCol}</th>
                      <th>{S.risco.limiar}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const hot = r.state === "ativo" && r.score > r.threshold;
                      const pct = Math.max(0, Math.min(100, Math.round(r.score * 100)));
                      return (
                        <tr key={r.workload} className={hot ? "hot" : ""}>
                          <td className="mono">{r.workload}</td>
                          <td>
                            <span className={`status ${r.state === "ativo" ? "status-done" : "status-investigating"}`}>
                              {S.risco.estado[r.state] ?? r.state}
                            </span>
                          </td>
                          <td>
                            {r.state === "ativo" ? (
                              <div className="meter-cell">
                                <span className="num">{formatScore(r.score)}</span>
                                <span className="meter" aria-hidden="true">
                                  <span
                                    className={`meter-fill ${hot ? "meter-fill--hot" : ""}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </span>
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="num">{formatScore(r.threshold)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          );
        }}
      </Async>
    </section>
  );
}

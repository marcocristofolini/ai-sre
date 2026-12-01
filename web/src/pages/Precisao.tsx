import { api } from "../api";
import { Async } from "../components";
import { S } from "../strings.pt";
import { useApi } from "../useApi";

export function Precisao() {
  const state = useApi(api.scoreboard);
  return (
    <section className="page-section">
      <header className="page-head">
        <div className="page-head-title">
          <h1>{S.precisao.titulo}</h1>
          <p className="page-subtitle">{S.precisao.aviso}</p>
        </div>
        <span className="tag">{S.precisao.rotulo}</span>
      </header>
      <Async state={state}>
        {(board) => {
          if (!board.measured) {
            return (
              <p className="empty-state">
                {board.reason === "invalid" ? S.precisao.invalido : S.precisao.semMedicao}
              </p>
            );
          }
          const rate = board.total > 0 ? Math.round((board.correct / board.total) * 100) : 0;
          return (
            <>
              <div className="stats-strip">
                <div className="stat-card">
                  <span className="stat-label">{S.precisao.corretos}</span>
                  <span className="stat-value big">{`${board.correct}/${board.total}`}</span>
                  <div className="meter" aria-hidden="true" style={{ marginTop: 6, maxWidth: "100%" }}>
                    <span className="meter-fill meter-fill--ok" style={{ width: `${rate}%` }} />
                  </div>
                </div>
                <div className="stat-card">
                  <span className="stat-label">{S.precisao.modelo}</span>
                  <span className="mono" style={{ fontSize: 15, fontWeight: 600, wordBreak: "break-word" }}>
                    {board.model}
                  </span>
                </div>
              </div>

              {(board.timestamp || board.git_commit || board.enabled_tools || board.injection_errors > 0 || (board.not_measurable ?? 0) > 0) && (
                <div className="card">
                  {(board.timestamp || board.git_commit || board.enabled_tools) && (
                    <dl className="facts" style={{ marginTop: 0 }}>
                      {board.timestamp && (
                        <>
                          <dt>{S.precisao.medidoEm}</dt>
                          <dd className="num">{board.timestamp}</dd>
                        </>
                      )}
                      {board.git_commit && (
                        <>
                          <dt>{S.precisao.commit}</dt>
                          <dd className="mono">{board.git_commit.slice(0, 12)}</dd>
                        </>
                      )}
                      {board.enabled_tools && (
                        <>
                          <dt>{S.precisao.ferramentas}</dt>
                          <dd>{board.enabled_tools.join(", ") || S.precisao.nenhumaFerramenta}</dd>
                        </>
                      )}
                    </dl>
                  )}
                  {board.injection_errors > 0 && (
                    <p className="warning">{S.precisao.errosInjecao(board.injection_errors)}</p>
                  )}
                  {(board.not_measurable ?? 0) > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <p className="muted" style={{ margin: "0 0 6px" }}>
                        {S.precisao.naoMediveis(board.not_measurable!)}
                      </p>
                      <ul className="simple-list muted" style={{ marginBottom: 0 }}>
                        {(board.scenarios ?? [])
                          .filter((r) => !r.measurable)
                          .map((r) => (
                            <li key={r.scenario_id}>{`${r.scenario_id}: ${r.reason ?? ""}`}</li>
                          ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="card">
                <h2>{S.precisao.calibracao}</h2>
                {board.calibration.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    {S.precisao.semCalibracao}
                  </p>
                ) : (
                  <>
                    <p className="muted" style={{ margin: "0 0 12px" }}>
                      {S.precisao.calibracaoExplica}
                    </p>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>{S.precisao.confiancaMedia}</th>
                            <th>{S.precisao.taxaAcerto}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {board.calibration.map((b, i) => {
                            const confPct = Math.round(b.confidence * 100);
                            const hitPct = Math.round(b.hit_rate * 100);
                            return (
                              <tr key={i}>
                                <td>
                                  <div className="meter-cell">
                                    <span className="num">{confPct}%</span>
                                    <span className="meter" aria-hidden="true">
                                      <span className="meter-fill" style={{ width: `${confPct}%` }} />
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div className="meter-cell">
                                    <span className="num">{hitPct}%</span>
                                    <span className="meter" aria-hidden="true">
                                      <span className="meter-fill meter-fill--ok" style={{ width: `${hitPct}%` }} />
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </>
          );
        }}
      </Async>
    </section>
  );
}

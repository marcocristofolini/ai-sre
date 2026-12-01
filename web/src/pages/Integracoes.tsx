import { api } from "../api";
import { Async } from "../components";
import { S } from "../strings.pt";
import { useApi } from "../useApi";

export function Integracoes() {
  const state = useApi(api.integrations);
  return (
    <section className="page-section">
      <header className="page-head">
        <div className="page-head-title">
          <h1>{S.integracoes.titulo}</h1>
          <p className="page-subtitle">{S.integracoes.descricao}</p>
        </div>
      </header>
      <Async state={state}>
        {(items) => (
          <ul className="integrations-grid">
            {items.map((i) => (
              <li key={i.id} className="card integration-card">
                <div className="integration-head">
                  <strong className="integration-name">{S.integracoes.nomes[i.id] ?? i.id}</strong>
                  <span className={`status ${i.configured ? "status-done" : ""}`}>
                    {i.configured ? S.integracoes.configurada : S.integracoes.naoConfigurada}
                  </span>
                </div>
                {i.detail && <span className="integration-detail">{i.detail}</span>}
              </li>
            ))}
          </ul>
        )}
      </Async>
    </section>
  );
}

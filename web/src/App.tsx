import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler } from "./api";
import { BrandMark } from "./components";
import { IncidentList, IncidentView } from "./pages/Incidentes";
import { Integracoes } from "./pages/Integracoes";
import { Login } from "./pages/Login";
import { Precisao } from "./pages/Precisao";
import { Risco } from "./pages/Risco";
import { S } from "./strings.pt";

type Route = { page: "incidentes" | "risco" | "precisao" | "integracoes"; id?: number };

/** Rotas por hash (#/incidentes/42): não colidem com as rotas da API no mesmo servidor. */
export function parseRoute(hash: string): Route {
  const [, page, rest] = hash.replace(/^#/, "").split("/");
  if (page === "risco" || page === "precisao" || page === "integracoes") return { page };
  const id = Number(rest);
  return page === "incidentes" && rest && Number.isInteger(id) && id > 0 ? { page: "incidentes", id } : { page: "incidentes" };
}

function NavIcon({ page }: { page: Route["page"] }): ReactNode {
  if (page === "incidentes") {
    return (
      <svg className="nav-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M10 3 2.5 16.5h15L10 3Z" strokeLinejoin="round" />
        <path d="M10 8.2v3.6M10 14.3h.01" strokeLinecap="round" />
      </svg>
    );
  }
  if (page === "risco") {
    return (
      <svg className="nav-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M2.5 13.5 7 9l3.5 3.5L17.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M13.5 5.5h4v4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (page === "precisao") {
    return (
      <svg className="nav-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="10" cy="10" r="7" />
        <circle cx="10" cy="10" r="3" />
        <path d="M10 3v2M10 15v2M3 10h2M15 10h2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="nav-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="3" y="3" width="5.5" height="5.5" rx="1" />
      <rect x="11.5" y="3" width="5.5" height="5.5" rx="1" />
      <rect x="3" y="11.5" width="5.5" height="5.5" rx="1" />
      <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1" />
    </svg>
  );
}

const NAV: { page: Route["page"]; label: string }[] = [
  { page: "incidentes", label: S.nav.incidentes },
  { page: "risco", label: S.nav.risco },
  { page: "precisao", label: S.nav.precisao },
  { page: "integracoes", label: S.nav.integracoes },
];

export function App() {
  const [user, setUser] = useState<string | null | undefined>(undefined); // undefined = verificando
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

  const check = useCallback(() => {
    api.me().then((m) => setUser(m.user), () => setUser(null));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    check();
  }, [check]);

  useEffect(() => {
    const on = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  if (user === undefined) return <p className="muted pad">{S.app.carregando}</p>;
  if (user === null) return <Login onLoggedIn={check} />;

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        {S.app.pularParaConteudo}
      </a>
      <nav className="sidebar" aria-label="principal">
        <div className="brand-row">
          <div className="brand">
            <BrandMark />
            <span>{S.app.nome}</span>
          </div>
          <span className="brand-pill">{S.app.somenteLeitura}</span>
        </div>
        <div className="nav-links">
          {NAV.map((n) => (
            <a key={n.page} href={`#/${n.page}`} aria-current={route.page === n.page ? "page" : undefined}>
              <NavIcon page={n.page} />
              <span>{n.label}</span>
            </a>
          ))}
        </div>
        <div className="spacer" />
        <div className="sidebar-foot">
          <span className="sidebar-user">
            <span className="user-dot" aria-hidden="true" />
            {S.nav.usuario}: {user}
          </span>
          <button
            className="btn-logout"
            onClick={() => {
              void api.logout().finally(() => setUser(null));
            }}
          >
            {S.nav.sair}
          </button>
        </div>
      </nav>
      <main id="main-content" className="content">
        {route.page === "incidentes" && (route.id ? <IncidentView id={route.id} /> : <IncidentList />)}
        {route.page === "risco" && <Risco />}
        {route.page === "precisao" && <Precisao />}
        {route.page === "integracoes" && <Integracoes />}
      </main>
    </div>
  );
}

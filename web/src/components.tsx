import type { ReactNode } from "react";
import { S } from "./strings.pt";
import type { Loaded } from "./useApi";

export function BrandMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="5" fill="#1d4ed8" />
      <path
        d="M5.5 15.5 10 8.5 13.8 13.5 18.2 7.5"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18.2" cy="7.5" r="1.7" fill="#93c5fd" />
    </svg>
  );
}

export function confidenceLevel(c: number): "alta" | "media" | "baixa" {
  return c >= 0.75 ? "alta" : c >= 0.5 ? "media" : "baixa";
}

export function ConfidenceBadge({ confidence }: { confidence: number }) {
  const level = confidenceLevel(confidence);
  return (
    <span className={`badge badge-${level}`} title={S.incidente.nivel[level]}>
      {S.incidente.confianca(Math.round(confidence * 100))}
    </span>
  );
}

export function formatScore(n: number): string {
  return n.toFixed(2).replace(".", ",");
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR");
}

/** Estados de carregamento/erro comuns; o conteúdo só renderiza com dados. */
export function Async<T>({ state, children }: { state: Loaded<T>; children: (data: T) => ReactNode }) {
  if (state.data !== null) return <>{children(state.data)}</>;
  if (state.error) {
    return (
      <div role="alert" className="error-banner">
        <span>{S.app.erroGenerico}</span>
        <button className="btn-sm" onClick={state.reload}>
          {S.app.tentarNovamente}
        </button>
      </div>
    );
  }
  return <p className="empty-state">{S.app.carregando}</p>;
}

import { Component, type ReactNode } from "react";
import { t } from "../lib/i18n";

/** Última barreira: um erro de tela não deixa a janela em branco. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null };

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  render() {
    if (this.state.message === null) return this.props.children;
    return (
      <main className="splash">
        <div className="splash-card" role="alert">
          <h1>{t("Esta tela parou de responder")}</h1>
          <p className="muted">{t("Seus dados estão salvos. Detalhe técnico: {detail}", { detail: this.state.message })}</p>
          <button className="btn primary" onClick={() => location.reload()}>
            {t("Recarregar")}
          </button>
        </div>
      </main>
    );
  }
}

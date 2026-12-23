import "@fontsource-variable/schibsted-grotesk";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/views.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";

// O menu de contexto do navegador (recarregar, voltar) só faz sentido em campos de texto.
document.addEventListener("contextmenu", (event) => {
  const target = event.target as Element | null;
  if (import.meta.env.PROD && !target?.closest("input, textarea")) event.preventDefault();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

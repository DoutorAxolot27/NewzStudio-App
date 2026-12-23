import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { dayOf, isTimeZone } from "./dates";
import { settled, toast, useStore } from "./store";

/** Fuso deste computador. */
export const systemTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Fuso configurado; usa o do computador se não houver um ou se o nome gravado não for reconhecido. */
export function useTimeZone(): string {
  const timeZone = useStore((s) => s.settings.timeZone);
  return useMemo(
    () => (timeZone !== "system" && isTimeZone(timeZone) ? timeZone : systemTimeZone()),
    [timeZone],
  );
}

// Um único relógio para o aplicativo inteiro, que avança a cada meio minuto.
let current = new Date();
let ticker: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (ticker === undefined) {
    current = new Date();
    ticker = setInterval(() => {
      current = new Date();
      for (const notify of listeners) notify();
    }, 30_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearInterval(ticker);
      ticker = undefined;
    }
  };
}

export const useNow = () => useSyncExternalStore(subscribe, () => current);

/** Dia de hoje no fuso configurado; só atualiza a tela quando o dia vira. */
export function useToday(): string {
  const timeZone = useTimeZone();
  return useSyncExternalStore(subscribe, () => dayOf(current, timeZone));
}

export function useChannelMap() {
  const channels = useStore((s) => s.channels);
  return useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
}

export type SaveStatus = "idle" | "pending" | "saved" | "error";

const DELAY_MS = 500;

/** Um por tela aberta com salvamento automático: grava o que falta e diz se conseguiu. */
const openSaves = new Set<() => Promise<boolean>>();

/** Mais que os 5 segundos que o banco espera quando outro programa o está usando. */
const CLOSE_LIMIT_MS = 8000;
const INSIST_MS = 15_000;

/**
 * Só fecha a janela depois de gravar tudo e sem envio em andamento. Se não der, avisa e continua aberta;
 * fechar de novo logo em seguida sai assim mesmo. Fica ligado desde a abertura, uma vez só.
 */
export function useSafeClose() {
  useEffect(() => {
    let warnedAt = 0;
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      const saving = Promise.all([...openSaves].map((save) => save())).then(async (done) => {
        await settled();
        return done.every(Boolean);
      });
      const limit = new Promise<boolean>((done) => setTimeout(() => done(false), CLOSE_LIMIT_MS));
      const saved = await Promise.race([saving, limit]);
      const sending = useStore.getState().uploads.some((u) => u.state === "enviando" || u.state === "fila");
      if ((saved && !sending) || Date.now() - warnedAt < INSIST_MS) return;
      event.preventDefault();
      warnedAt = Date.now();
      toast(
        saved
          ? "Há um envio em andamento. Feche de novo para sair: ele fica pausado e continua quando você voltar."
          : "Não deu para salvar tudo. Feche de novo para sair mesmo assim.",
        "error",
      );
    });
    return () => void unlisten.then((stop) => stop()).catch(() => undefined);
  }, []);
}

/**
 * Salva sozinho após uma pausa na digitação, ao sair da tela e, com `useSafeClose`, ao fechar a janela.
 * Se a gravação falhar, o que foi digitado fica guardado para a próxima tentativa.
 */
export function useAutosave<P extends object>(save: (patch: P) => Promise<boolean>) {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const pending = useRef<Partial<P>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<void>>(Promise.resolve());
  const latestSave = useRef(save);
  latestSave.current = save;

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    running.current = running.current.then(async () => {
      const patch = pending.current;
      if (Object.keys(patch).length === 0) return;
      pending.current = {};
      const ok = await latestSave.current(patch as P);
      if (!ok) pending.current = { ...patch, ...pending.current };
      const clean = Object.keys(pending.current).length === 0;
      setStatus(ok ? (clean ? "saved" : "pending") : "error");
    });
    return running.current;
  }, []);

  const change = useCallback(
    (patch: Partial<P>) => {
      Object.assign(pending.current, patch);
      setStatus("pending");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, DELAY_MS);
    },
    [flush],
  );

  /** Esquece um campo que deixou de ser válido, para não travar a gravação dos outros. */
  const discard = useCallback((key: keyof P) => {
    delete pending.current[key];
  }, []);

  useEffect(() => {
    const save = async () => {
      await flush();
      return Object.keys(pending.current).length === 0;
    };
    openSaves.add(save);
    return () => {
      openSaves.delete(save);
      void flush();
    };
  }, [flush]);

  return { status, change, discard, flush };
}

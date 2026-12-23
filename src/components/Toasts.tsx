import { useEffect, useRef } from "react";
import { useStore } from "../lib/store";

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const ref = useRef<HTMLDivElement>(null);

  // Reabrir o popover o coloca acima de qualquer janela aberta depois dele.
  useEffect(() => {
    const element = ref.current;
    if (!element?.showPopover) return;
    if (element.matches(":popover-open")) element.hidePopover();
    if (toasts.length > 0) element.showPopover();
  }, [toasts]);

  return (
    <div ref={ref} popover="manual" className="toasts" role="status">
      {toasts.map((toast) => (
        <p key={toast.id} className={`toast ${toast.kind}`}>
          {toast.text}
        </p>
      ))}
    </div>
  );
}

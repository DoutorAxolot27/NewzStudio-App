import { X } from "lucide-react";
import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { useStore } from "../lib/store";
import { inkOn } from "../lib/text";
import type { Channel } from "../lib/types";
import { t } from "../lib/i18n";

export function Button({
  kind = "plain",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "plain" | "primary" | "ghost" | "danger" }) {
  return <button type="button" className={`btn ${kind} ${className}`} {...props} />;
}

/** Botão só com ícone: o rótulo é obrigatório porque é o único nome que ele tem. */
export function IconButton({
  label,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...props} />
  );
}

export const channelStyle = (channel: Channel | undefined) =>
  ({
    "--ch": channel?.color ?? "#7b8d84",
    "--ch-ink": inkOn(channel?.color ?? "#7b8d84"),
  }) as CSSProperties;

/** A foto do canal no YouTube ou, sem conexão, a sigla na cor dele. */
export function Badge({ channel, size = "md" }: { channel: Channel | undefined; size?: "sm" | "md" | "lg" }) {
  const photo = useStore((s) => s.connections.find((c) => c.channelId === channel?.id)?.avatar);
  if (photo) {
    return (
      <span className={`badge photo ${size}`} title={channel?.name} aria-hidden="true">
        <img src={photo} alt="" draggable={false} />
      </span>
    );
  }
  return (
    <span className={`badge ${size}`} style={channelStyle(channel)} title={channel?.name} aria-hidden="true">
      {channel?.code ?? "?"}
    </span>
  );
}

export function Field({ label, hint, error, children }: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  /** Um único controle: recebe o id do rótulo e a descrição. */
  children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const id = useId();
  const note = error || hint;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      {cloneElement(children, { id, "aria-describedby": note ? `${id}-note` : undefined })}
      {note && (
        <span id={`${id}-note`} className={error ? "field-error" : "field-hint"} role={error ? "alert" : undefined}>
          {note}
        </span>
      )}
    </div>
  );
}

export function Segmented<T extends string>({ label, value, options, disabled, onChange }: {
  label: string;
  value: T;
  disabled?: boolean;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="segmented" disabled={disabled}>
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option.id}>
          <input
            type="radio"
            name={name}
            checked={option.id === value}
            onChange={() => onChange(option.id)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function ChannelPicker({ channels, value, onChange, compact = false }: {
  channels: Channel[];
  value: number;
  onChange: (id: number) => void;
  compact?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={`channel-picker ${compact ? "compact" : ""}`}>
      <legend className="sr-only">{t("Canal")}</legend>
      {channels.map((channel) => (
        <label key={channel.id} style={channelStyle(channel)} title={channel.name}>
          <input
            type="radio"
            name={name}
            aria-label={channel.name}
            checked={channel.id === value}
            onChange={() => onChange(channel.id)}
          />
          <Badge channel={channel} size={compact ? "md" : "sm"} />
          {!compact && <span>{channel.name}</span>}
        </label>
      ))}
    </fieldset>
  );
}

export function PageHeader({ title, note, children }: {
  title: string;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {note && <p className="muted">{note}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}

const CloseContext = createContext<() => void>(() => undefined);
/** Fecha a janela ou gaveta atual com a animação de saída. */
export const useClose = () => useContext(CloseContext);

const EXIT_MS = 150;

/** `<dialog>` nativo: foco preso, Esc e fundo inerte vêm do próprio navegador. */
export function Modal({ label, variant = "window", lightDismiss = false, onClose, children }: {
  label: string;
  variant?: "window" | "drawer";
  /** Clicar fora fecha. Só para telas que salvam sozinhas: em formulários, perderia o texto. */
  lightDismiss?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const finished = useRef(false);
  const latestClose = useRef(onClose);
  latestClose.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    latestClose.current();
  }, []);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    ref.current?.setAttribute("data-closing", "");
    setTimeout(finish, EXIT_MS);
  }, [finish]);

  return (
    <dialog
      ref={ref}
      className={variant}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        if (event.target === ref.current) close();
      }}
      // O navegador pode fechar sem esperar a animação, por exemplo com Esc repetido.
      onClose={(event) => {
        if (event.target === ref.current && !ref.current.open) finish();
      }}
      onMouseDown={(event) => {
        if (lightDismiss && event.target === ref.current) close();
      }}
    >
      <div className="modal-body" tabIndex={-1} autoFocus>
        <CloseContext value={close}>{children}</CloseContext>
      </div>
    </dialog>
  );
}

export function ModalHeader({ title, children }: { title: string; children?: ReactNode }) {
  const close = useClose();
  return (
    <header className="modal-header">
      <h2>{title}</h2>
      {children}
      <IconButton label={t("Fechar")} onClick={close}>
        <X size={18} />
      </IconButton>
    </header>
  );
}

export function Confirm({ title, children, action, keep, onConfirm, onClose }: {
  title: string;
  children: ReactNode;
  action: string;
  /** Texto de quem desiste, quando “Cancelar” confundiria. */
  keep?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal label={title} onClose={onClose}>
      <ConfirmBody title={title} action={action} keep={keep} onConfirm={onConfirm}>
        {children}
      </ConfirmBody>
    </Modal>
  );
}

function ConfirmBody({ title, children, action, keep = t("Cancelar"), onConfirm }: {
  title: string;
  children: ReactNode;
  action: string;
  keep?: string;
  onConfirm: () => void;
}) {
  const close = useClose();
  return (
    <div className="confirm">
      <h2>{title}</h2>
      <p className="muted">{children}</p>
      <div className="form-actions">
        <Button onClick={close}>{keep}</Button>
        <Button
          kind="danger"
          onClick={() => {
            onConfirm();
            close();
          }}
        >
          {action}
        </Button>
      </div>
    </div>
  );
}

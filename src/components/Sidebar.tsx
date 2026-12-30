import {
  CalendarDays,
  FolderOpen,
  Kanban,
  LayoutGrid,
  Lightbulb,
  Search,
  Settings,
  Tv,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { go, search, useStore, type View } from "../lib/store";
import { t, type Label } from "../lib/i18n";

type Item = { view: View; label: Label; icon: LucideIcon; planning?: boolean };

const ITEMS: Item[] = [
  { view: "canais", label: "Canais", icon: Tv },
  { view: "publicar", label: "Publicar", icon: Upload },
  { view: "calendario", label: "Calendário", icon: CalendarDays },
  { view: "inicio", label: "Visão geral", icon: LayoutGrid },
  { view: "ideias", label: "Ideias", icon: Lightbulb },
  { view: "producao", label: "Produção", icon: Kanban, planning: true },
  { view: "projetos", label: "Projetos", icon: FolderOpen, planning: true },
];

export function Mark() {
  return (
    <svg viewBox="260 150 504 700" className="mark" aria-hidden="true">
      <path
        fill="currentColor"
        d="M512 168C600 300 744 432 744 604A232 232 0 0 1 280 604C280 432 424 300 512 168Z"
      />
      <path
        className="mark-play"
        d="M456 498V710Q456 736 479 723L645 623Q666 604 645 585L479 485Q456 472 456 498Z"
      />
    </svg>
  );
}

function NavItem({ item }: { item: Item }) {
  const active = useStore((s) => s.view === item.view);
  const Icon = item.icon;
  return (
    <li>
      <button type="button" className="nav-item" aria-current={active ? "page" : undefined} onClick={() => go(item.view)}>
        <Icon size={17} strokeWidth={1.9} />
        <span>{t(item.label)}</span>
        {item.view === "publicar" && <Sending />}
      </button>
    </li>
  );
}

/** O envio aparece no menu para dar para acompanhar de qualquer tela. */
function Sending() {
  const live = useStore((s) => s.live);
  if (!live) return null;
  const percent = Math.floor((live.sent / live.total) * 100);
  return <small aria-label={t("enviando, {percent}%", { percent })}>{percent}%</small>;
}

export function Sidebar() {
  const planning = useStore((s) => s.settings.planning);
  return (
    <nav className="sidebar" aria-label={t("Principal")}>
      <p className="wordmark">
        <Mark /> NewzStudio
      </p>
      <button type="button" className="search-button" aria-keyshortcuts="Control+K" onClick={() => search(true)}>
        <Search size={15} strokeWidth={2} />
        <span>{t("Buscar")}</span>
        <kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      <ul>
        {ITEMS.filter((item) => planning || !item.planning).map((item) => (
          <NavItem key={item.view} item={item} />
        ))}
      </ul>
      <ul className="nav-end">
        <NavItem item={{ view: "configuracoes", label: "Configurações" as const, icon: Settings }} />
      </ul>
    </nav>
  );
}

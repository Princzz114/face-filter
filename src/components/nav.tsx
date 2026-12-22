import type { ReactNode } from "react";
import { Aperture, House, UserRound } from "lucide-react";

export type Tab = "feed" | "studio" | "you";

export function Nav({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav className="nav-pad grid grid-cols-3 border-t border-border bg-bg" aria-label="Primary">
      <NavButton active={tab === "feed"} label="Stage" onClick={() => onChange("feed")}>
        <House size={22} />
      </NavButton>
      <button
        type="button"
        className="flex flex-col items-center gap-1 py-2 text-muted"
        aria-current={tab === "studio" ? "page" : undefined}
        onClick={() => onChange("studio")}
      >
        <span className="grid size-12 place-items-center rounded-full bg-primary text-primary-fg">
          <Aperture size={22} />
        </span>
        <span className="text-xs">Create</span>
      </button>
      <NavButton active={tab === "you"} label="You" onClick={() => onChange("you")}>
        <UserRound size={22} />
      </NavButton>
    </nav>
  );
}

function NavButton({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex flex-col items-center gap-1 py-3 text-xs ${active ? "text-primary" : "text-muted"}`}
    >
      {children}
      {label}
    </button>
  );
}

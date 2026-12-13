import Link from "next/link";
import type { ReactNode } from "react";
import { team } from "@/lib/teams";

// Shared primitives. Screens compose these; they do not restyle them.

export function TeamBadge({ teamId, size = 36 }: { teamId: string; size?: number }) {
  const t = team(teamId);
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full font-sans font-extrabold"
      style={{
        width: size,
        height: size,
        background: t.shirt,
        color: t.ink,
        boxShadow: `inset 0 0 0 ${Math.max(2, size / 14)}px ${t.trim}`,
        fontSize: size * 0.36,
        letterSpacing: "0.02em",
      }}
    >
      {t.short}
    </span>
  );
}

export function Shirt({ teamId, size = 64, star = false }: { teamId: string; size?: number; star?: boolean }) {
  const t = team(teamId);
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      <path
        d="M22 6 8 14 4 28l10 3 2-7v34h32V24l2 7 10-3-4-14L42 6c-2 5-6 7-10 7s-8-2-10-7Z"
        fill={t.shirt}
        stroke={t.trim}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M22 6c2 5 6 7 10 7s8-2 10-7" fill="none" stroke={t.trim} strokeWidth="3" />
      {star ? (
        <path d="m32 27 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8Z" fill="#ffc845" stroke="#10160f" strokeWidth="1" />
      ) : (
        <rect x="28" y="23" width="8" height="8" rx="1.5" fill={t.trim} />
      )}
    </svg>
  );
}

export type IconName = "voucher" | "scarf" | "ball" | "shirt" | "ticket" | "signed";

export function RewardIcon({ icon, teamId, size = 56 }: { icon: IconName; teamId: string; size?: number }) {
  const t = team(teamId);
  if (icon === "shirt") return <Shirt teamId={teamId} size={size} />;
  if (icon === "signed") return <Shirt teamId={teamId} size={size} star />;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      {icon === "ball" && (
        <>
          <circle cx="32" cy="32" r="24" fill="#f2f5ee" stroke="#10160f" strokeWidth="2.5" />
          <path d="m32 21 10 7-4 12H26l-4-12Z" fill="#10160f" />
          <path d="M32 21V8M42 28l12-5M38 40l8 11M26 40l-8 11M22 28l-12-5" stroke="#10160f" strokeWidth="2.5" />
        </>
      )}
      {icon === "scarf" && (
        <>
          <rect x="6" y="22" width="52" height="16" rx="3" fill={t.shirt} stroke={t.trim} strokeWidth="2.5" />
          <path d="M18 22v16M30 22v16M42 22v16" stroke={t.trim} strokeWidth="5" />
          <path d="M8 38v10M13 38v10M51 38v10M56 38v10" stroke={t.trim} strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      {icon === "ticket" && (
        <>
          <path
            d="M8 18h48v9a5 5 0 0 0 0 10v9H8v-9a5 5 0 0 0 0-10Z"
            fill="#ffc845"
            stroke="#10160f"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path d="M40 20v24" stroke="#10160f" strokeWidth="2" strokeDasharray="3 3" />
          <path d="M17 27h15M17 33h11" stroke="#10160f" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      {icon === "voucher" && (
        <>
          <rect x="8" y="14" width="48" height="36" rx="6" fill="#dc143c" stroke="#10160f" strokeWidth="2.5" />
          <circle cx="25" cy="26" r="4" fill="none" stroke="#10160f" strokeWidth="2.5" />
          <circle cx="39" cy="38" r="4" fill="none" stroke="#10160f" strokeWidth="2.5" />
          <path d="M41 23 23 41" stroke="#10160f" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export type ViewModeName = "stadium" | "home" | "phone" | "driving";

export const VIEW_LABEL: Record<ViewModeName, string> = { stadium: "Stadium", home: "Home", phone: "Phone", driving: "Driving" };

export function VenueTag({ venue }: { venue: ViewModeName }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[0.625rem] font-extrabold uppercase tracking-[0.14em] ${
        venue === "stadium" ? "bg-gold/15 text-gold" : "bg-white/12 text-chalk"
      }`}
    >
      {VIEW_LABEL[venue]}
    </span>
  );
}

export function Progress({ current, target, tone = "brand" }: { current: number; target: number; tone?: "brand" | "gold" }) {
  const pct = Math.max(0, Math.min(100, (current / target) * 100));
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-turf"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={current}
    >
      <div
        className={`h-full origin-left rounded-full transition-transform duration-700 ease-snap ${tone === "gold" ? "bg-gold" : "bg-brand"}`}
        style={{ transform: `scaleX(${pct / 100})` }}
      />
    </div>
  );
}

/** The standard surface. `interactive` adds hover lift for cards that are links or buttons. */
export function Card({
  children,
  className = "",
  interactive = false,
  as: Tag = "section",
}: {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
  as?: "section" | "div" | "article" | "li";
}) {
  return <Tag className={`card p-5 lg:p-6 ${interactive ? "card-interactive" : ""} ${className}`}>{children}</Tag>;
}

export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`eyebrow ${className}`}>{children}</p>;
}

/** Top of every page: small label, one big line, optional supporting sentence and actions on the right. */
export function PageHeader({
  eyebrow,
  title,
  children,
  actions,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6 pb-2 pt-2 lg:pt-6">
      <div className="min-w-0 max-w-3xl">
        {eyebrow ? (
          <p className="eyebrow mb-4 flex items-center gap-3">
            <span aria-hidden className="h-0.5 w-8 bg-brand-soft" />
            {eyebrow}
          </p>
        ) : null}
        <h1 className="display text-[3.4rem] uppercase leading-[0.9] sm:text-7xl lg:text-[5.75rem]">{title}</h1>
        <div aria-hidden className="flag-rule mt-6 w-20" />
        {children ? <div className="mt-5 max-w-2xl text-[1.0625rem] leading-relaxed text-mute">{children}</div> : null}
      </div>
      {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 lg:shrink-0">{actions}</div> : null}
    </header>
  );
}

/** A number with its label underneath. The number is the hero; the label is quiet. */
export function Stat({
  label,
  value,
  tone = "chalk",
  size = "md",
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: "chalk" | "brand" | "gold" | "flare";
  size?: "sm" | "md" | "lg";
}) {
  const color = { chalk: "text-chalk", brand: "text-brand-soft", gold: "text-gold", flare: "text-flare" }[tone];
  const scale = { sm: "text-2xl", md: "text-3xl sm:text-4xl", lg: "text-[2.6rem] sm:text-6xl" }[size];
  return (
    <div className="min-w-0">
      <dd className={`num font-bold leading-none ${scale} ${color}`}>{value}</dd>
      <dt className="eyebrow mt-1.5 truncate">{label}</dt>
    </div>
  );
}

// Square-shouldered, letter-spaced sans caps. Every size is at least 44px tall.
const BUTTON_BASE =
  "inline-flex select-none items-center justify-center gap-2 rounded-md font-sans font-extrabold uppercase tracking-[0.12em] transition duration-150 ease-snap active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45";

const BUTTON_KIND = {
  // White on red: the one primary action per view.
  primary: "bg-chalk text-ink hover:bg-[#f3e3e4]",
  // Polish red, for the rare accent action.
  accent: "bg-brand text-white hover:bg-brand-deep",
  // Dark grey: the secondary surface.
  ghost: "border border-white/12 bg-slate text-chalk hover:border-white/30 hover:bg-[#4d4c4e]",
  quiet: "text-mute hover:bg-white/8 hover:text-chalk",
  danger: "bg-flare text-ink hover:opacity-90",
};

const BUTTON_SIZE = {
  sm: "h-11 px-4 text-[0.75rem]",
  md: "h-12 px-5 text-[0.8125rem]",
  lg: "h-14 px-7 text-[0.875rem]",
};

type ButtonLook = { kind?: keyof typeof BUTTON_KIND; size?: keyof typeof BUTTON_SIZE; className?: string };

export function Button({
  children,
  onClick,
  kind = "primary",
  size = "md",
  disabled,
  type = "button",
  className = "",
}: ButtonLook & { children: ReactNode; onClick?: () => void; disabled?: boolean; type?: "button" | "submit" }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={`${BUTTON_BASE} ${BUTTON_KIND[kind]} ${BUTTON_SIZE[size]} ${className}`}>
      {children}
    </button>
  );
}

/** A link that looks like a Button. */
export function LinkButton({ children, href, kind = "primary", size = "md", className = "" }: ButtonLook & { children: ReactNode; href: string }) {
  return (
    <Link href={href} className={`${BUTTON_BASE} ${BUTTON_KIND[kind]} ${BUTTON_SIZE[size]} ${className}`}>
      {children}
    </Link>
  );
}

/** Pick one of a few options: tabs, filters, speeds. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-lg border border-white/10 bg-turf p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`h-11 rounded-md px-4 text-sm font-bold transition duration-150 ease-snap active:scale-[0.97] ${
              on ? "bg-chalk text-ink" : "text-mute hover:bg-white/8 hover:text-chalk"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-flare/40 bg-turf px-4 py-3 text-sm font-semibold text-flare">
      {children}
    </p>
  );
}

export function fmt(n: number): string {
  return n.toLocaleString("en");
}

/** A quiet line that says plainly what is a demo shortcut. */
export function DemoNote({ children }: { children: ReactNode }) {
  return <p className="max-w-2xl text-xs leading-relaxed text-dim">{children}</p>;
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, HelpCircle, Info, Loader2, XCircle } from "lucide-react";

export function Card({ title, subtitle, actions, children, className = "" }: {
  title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div>
            {/* Le sous-titre explicatif n'encombre plus la carte : il est dans une bulle « ? » au survol. */}
            {title && <h2>{title}{subtitle && <InfoTip text={subtitle} />}</h2>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHead({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <InfoTip text={description} />}
      </div>
      {actions}
    </header>
  );
}

export function Stat({ label, value, delta, deltaGood = true, icon, size }: {
  label: ReactNode; value: ReactNode; delta?: ReactNode; deltaGood?: boolean; icon?: ReactNode; size?: "sm";
}) {
  return (
    <div className="stat">
      <span className="stat-label">{icon}{label}</span>
      <span className={`stat-value tabular ${size ?? ""}`}>{value}</span>
      {delta && (
        <span className={`stat-delta ${deltaGood ? "delta-good" : "delta-bad"}`}>
          {deltaGood ? <ArrowDown size={13} aria-hidden /> : <ArrowUp size={13} aria-hidden />}
          {delta}
        </span>
      )}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden />
      <span>{label}</span>
    </label>
  );
}

/** Champ libellé. `group` : pour un groupe de boutons (un <label> activerait le premier bouton au clic sur le texte). */
export function Field({ label, hint, children, group }: { label: ReactNode; hint?: ReactNode; children: ReactNode; group?: boolean }) {
  const head = <span className="field-label"><span>{label}</span>{hint && <span className="subtle">{hint}</span>}</span>;
  return group
    ? <div className="field" role="group">{head}{children}</div>
    : <label className="field">{head}{children}</label>;
}

export function Select<T extends string>({ value, options, onChange, ariaLabel }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; ariaLabel?: string;
}) {
  return (
    <select className="select" value={value} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

type Tone = "warning" | "critical" | "good" | "info";
const ICONS: Record<Tone, ReactNode> = {
  warning: <AlertTriangle size={16} aria-hidden />,
  critical: <XCircle size={16} aria-hidden />,
  good: <CheckCircle2 size={16} aria-hidden />,
  info: <Info size={16} aria-hidden />,
};

export function Callout({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <div className={`callout callout-${tone}`} role={tone === "critical" ? "alert" : undefined}>{ICONS[tone]}<div>{children}</div></div>;
}

export function Badge({ tone, children }: { tone?: "brand" | "good" | "warning" | "critical"; children: ReactNode }) {
  return <span className={`badge ${tone ? `badge-${tone}` : ""}`}>{children}</span>;
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 size={size} className="spin" aria-label="Chargement" />;
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <h3>{title}</h3>
      {children && <p className="small">{children}</p>}
    </div>
  );
}

export function Skeleton({ height = 120 }: { height?: number }) {
  return <div className="skeleton" style={{ height }} aria-hidden />;
}

export function Meter({ value, low }: { value: number; low?: boolean }) {
  return (
    <div className={`meter ${low ? "low" : ""}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <span style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

/** Petite bulle d'explication au survol ou au focus clavier (jargon expliqué en une phrase). */
export function InfoTip({ text }: { text: ReactNode }) {
  return (
    <span className="tip" tabIndex={0} aria-label={typeof text === "string" ? text : "Explication"} role="note">
      <HelpCircle size={13} aria-hidden />
      <span className="tip-bubble" aria-hidden>{text}</span>
    </span>
  );
}

type MetricKind = "energy" | "co2" | "water" | "brand" | "good";

export function Metric({ kind, icon, label, value, sub, tip }: {
  kind: MetricKind; icon: ReactNode; label: ReactNode; value: ReactNode; sub?: ReactNode; tip?: string;
}) {
  return (
    <div className="metric">
      <div className={`icon-tile t-${kind}`}>{icon}</div>
      <div className="metric-body">
        <span className="stat-label">{label}{tip && <InfoTip text={tip} />}</span>
        <span className={`stat-value sm tabular v-${kind}`}>{value}</span>
        {sub && <span className="small">{sub}</span>}
      </div>
    </div>
  );
}

/** Jauge circulaire (part économisée). */
export function Ring({ value, size = 96, stroke = 10, color = "var(--brand)", label, caption }: {
  value: number; size?: number; stroke?: number; color?: string; label: ReactNode; caption?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(v * 100)} %`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v)} style={{ transition: "stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)" }} />
      </svg>
      <div className="ring-label"><b>{label}</b>{caption && <span>{caption}</span>}</div>
    </div>
  );
}

/** Nombre qui s'anime jusqu'à sa valeur (respecte « réduire les animations »). */
export function CountUp({ value, format }: { value: number; format: (v: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setShown(value); return; }
    const start = performance.now(), a = from.current, dur = 700;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(a + (value - a) * eased);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(shown)}</>;
}

export function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={t.value === value} onClick={() => onChange(t.value)}>{t.label}</button>
      ))}
    </div>
  );
}

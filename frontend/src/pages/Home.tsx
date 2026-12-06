import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, FlaskConical, History, Languages, Leaf, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { api, type Results } from "../api";
import { useApp } from "../context";
import { pct } from "../format";
import { Card, CountUp } from "../components/ui";
import { isUnlocked, STEPS } from "../components/Journey";

const TRY = [
  { flag: "FR", text: "Écris une fonction Python qui trie une liste de dictionnaires par date" },
  { flag: "FR", text: "Explique-moi la photosynthèse simplement" },
  { flag: "EN", text: "Book a flight to Paris and add it to my calendar" },
  { flag: "AR", text: "ما هي عاصمة اليابان؟" },
  { flag: "TN", text: "chnowa a7sen tari9a bech nrevisi l examen mta3 physique ?" },
];

const STEP_TEXT = [
  "Texte, image ou les deux, en 4 langues.",
  "Qualité, énergie, CO₂, eau, rapidité.",
  "La région cloud la moins carbonée.",
  "L'économie sur une année.",
  "Synthèse et plan d'action en PDF.",
];

const RESOURCES = [
  { to: "/historique", icon: History, title: "Historique & suivi", text: "Impact cumulé et corrections." },
  { to: "/methode", icon: FlaskConical, title: "Résultats & méthode", text: "Formules, mesures et limites." },
];

export default function Home() {
  const { meta, journey } = useApp();
  const next = STEPS.find((st) => !st.done(journey)) ?? STEPS[STEPS.length - 1];
  const started = STEPS.some((st) => st.done(journey));
  const navigate = useNavigate();
  const [res, setRes] = useState<Results | null>(null);
  useEffect(() => { api.results().then(setRes).catch(() => undefined); }, []);

  const eq = (res?.gains ?? []).filter((g) => g["mode"] === res?.default_mode);
  const mean = (k: string) => (eq.length ? eq.reduce((s, g) => s + Number(g[k]), 0) / eq.length : 0);
  const kpis = [
    { v: mean("gain_énergie_vs_A"), l: "d'énergie en moins", f: (x: number) => `−${pct(x)}` },
    { v: mean("gain_co2_vs_A"), l: "d'émissions de CO₂", f: (x: number) => `−${pct(x)}` },
    { v: mean("gain_eau_vs_A"), l: "de consommation d'eau", f: (x: number) => `−${pct(x)}` },
    { v: meta?.n_models ?? 0, l: "modèles d'IA comparés", f: (x: number) => `${Math.round(x)}` },
  ];

  return (
    <div className="page">
      <section className="landing-hero fade-in">
        <Leaf size={300} className="hero-leaf" aria-hidden />
        <span className="pill"><Sparkles size={14} aria-hidden /> MindShift 3.0 · IA sobre</span>
        <h1>Le bon modèle d'IA pour chaque question, au juste coût pour la planète.</h1>
        <p>Le modèle le plus sobre qui garde la qualité, puis la région cloud la moins carbonée.</p>
        <div className="cta">
          <Link to={started ? next.to : "/assistant"} className="btn btn-lg btn-white">
            {started ? <>Reprendre : étape {next.n} · {next.short}</> : "Commencer le parcours"} <ArrowRight size={17} aria-hidden />
          </Link>
          <a href="#parcours" className="btn btn-lg btn-glass">Comment ça marche ?</a>
        </div>
        <div className="kpi-strip">
          {kpis.map((k) => (
            <div className="kpi" key={k.l}>
              <b className="tabular">{res || k.l.includes("modèles") ? <CountUp value={k.v} format={k.f} /> : "…"}</b>
              <span>{k.l}</span>
            </div>
          ))}
        </div>
        <div className="quick-pills">
          {STEPS.map((st) => isUnlocked(st.n, journey) ? (
            <Link key={st.n} to={st.to} className="quick-pill"><st.icon size={15} aria-hidden /> {st.short}</Link>
          ) : (
            <span key={st.n} className="quick-pill locked" title={`Terminez d'abord l'étape ${st.n - 1}`}><Lock size={13} aria-hidden /> {st.short}</span>
          ))}
        </div>
      </section>

      <section id="parcours" className="stack">
        <div>
          <div className="eyebrow">Votre parcours</div>
          <h2 style={{ fontSize: 22 }}>5 étapes, de la question au plan d'action</h2>
        </div>
        <ol className="path">
          {STEPS.map((st, i) => {
            const done = st.done(journey);
            const open = isUnlocked(st.n, journey);
            const body = <>
              <div className="path-top">
                <span className="path-num">{done ? <Check size={18} strokeWidth={3} aria-label="terminée" /> : open ? st.n : <Lock size={16} aria-label="verrouillée" />}</span>
                <st.icon size={22} aria-hidden className="path-icon" />
              </div>
              <span className="path-q">{st.question}</span>
              <h3>{st.title}</h3>
              <p className="small">{STEP_TEXT[i]}</p>
              <span className="path-go">{!open ? "Verrouillée" : done ? "Revoir" : st.n === next.n ? "Commencer ici" : "Ouvrir"} {open && <ArrowRight size={14} aria-hidden />}</span>
            </>;
            return (
              <li key={st.n} className={`s${st.n}`}>
                {open ? <Link to={st.to} className="path-card">{body}</Link> : <div className="path-card is-locked" aria-disabled>{body}</div>}
              </li>
            );
          })}
        </ol>
      </section>

      <Card title="Essayez avec un exemple">
        <div className="row">
          {TRY.map((e) => (
            <button key={e.text} className="chip" dir="auto" onClick={() => navigate(`/assistant?q=${encodeURIComponent(e.text)}`)}>
              <span className="lang-tag">{e.flag}</span>{e.text}
            </button>
          ))}
        </div>
      </Card>

      <div className="grid cols-2">
        <Card>
          <div className="metric">
            <div className="icon-tile lg t-good"><ShieldCheck size={22} aria-hidden /></div>
            <div className="stack-sm">
              <h3>La qualité d'abord</h3>
              <p className="small"><b className="v-good">≥ 90 %</b> du meilleur score sur un benchmark reconnu, dans le délai fixé.</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="metric">
            <div className="icon-tile lg t-water"><Languages size={22} aria-hidden /></div>
            <div className="stack-sm">
              <h3>Pensé pour la Tunisie</h3>
              <p className="small">Français, anglais, arabe et derja · seuil relevé de <b className="v-brand">+5 pts</b> pour l'arabe et la derja.</p>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid cols-2">
        {RESOURCES.map(({ to, icon: Icon, title, text }) => (
          <Link key={to} to={to} className="card interactive">
            <div className="metric">
              <div className="icon-tile t-brand"><Icon size={19} aria-hidden /></div>
              <div className="stack-sm"><h3>{title}</h3><p className="small">{text}</p></div>
              <ArrowRight size={16} aria-hidden style={{ marginLeft: "auto", color: "var(--brand)" }} />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

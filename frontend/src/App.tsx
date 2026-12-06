import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Check, ChevronDown, FlaskConical, HelpCircle, History, Home as HomeIcon, Leaf, Lock, Moon, Sun } from "lucide-react";
import { ACCENTS, AppProvider, useApp } from "./context";
import { isUnlocked, nextStep, STEPS, type StepN } from "./components/Journey";
import HelpDrawer from "./components/HelpDrawer";
import Motion from "./components/Motion";
import { Callout, Skeleton } from "./components/ui";

const Home = lazy(() => import("./pages/Home"));
const Assistant = lazy(() => import("./pages/Assistant"));
const Models = lazy(() => import("./pages/Models"));
const Simulator = lazy(() => import("./pages/Simulator"));
const HistoryPage = lazy(() => import("./pages/History"));
const Method = lazy(() => import("./pages/Method"));
const Report = lazy(() => import("./pages/Report"));
const NetworkPage = lazy(() => import("./pages/Network"));

const STEP_LABELS = ["Analyser", "Comparer", "Localiser", "Projeter", "Bilan"];

/** Chaque nouvelle page s'ouvre en haut. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior }); }, [pathname]);
  return null;
}

/** Une étape verrouillée renvoie vers la première étape à faire. */
function Gate({ n, children }: { n: StepN; children: ReactNode }) {
  const { journey } = useApp();
  if (isUnlocked(n, journey)) return <>{children}</>;
  const todo = nextStep(journey);
  return (
    <div className="page">
      <section className={`locked-card s${todo.n}`}>
        <span className="locked-icon"><Lock size={28} aria-hidden /></span>
        <h1>Étape {n} verrouillée</h1>
        <p>Terminez d'abord l'étape {todo.n} · {todo.short}.</p>
        <Link to={todo.to} className="btn btn-lg btn-step">Aller à l'étape {todo.n} <todo.icon size={17} aria-hidden /></Link>
      </section>
    </div>
  );
}

function ResourcesMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const active = pathname.startsWith("/historique") || pathname.startsWith("/methode");
  return (
    <div className="topnav-menu" ref={ref}>
      <button className={`topnav-link ${active ? "active" : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <FlaskConical size={16} aria-hidden /><span>Ressources</span><ChevronDown size={14} aria-hidden className="chev" />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          <NavLink to="/historique" role="menuitem"><History size={16} aria-hidden /> Historique & suivi</NavLink>
          <NavLink to="/methode" role="menuitem"><FlaskConical size={16} aria-hidden /> Résultats & méthode</NavLink>
        </div>
      )}
    </div>
  );
}

function Shell() {
  const { meta, metaError, mode, setMode, accent, setAccent, setHelpOpen, journey } = useApp();
  const { pathname } = useLocation();
  return (
    <div className="shell">
      <ScrollToTop />
      <Motion />
      <div className="bg-orbs" aria-hidden><span /><span /><span /></div>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand" aria-label="EcoPilot, accueil">
            <div className="brand-mark"><Leaf size={19} aria-hidden /></div>
            <span className="brand-name">EcoPilot</span>
          </Link>
          <nav className="topnav" aria-label="Navigation principale">
            <NavLink to="/" end className={({ isActive }) => `topnav-link ${isActive ? "active" : ""}`}>
              <HomeIcon size={16} aria-hidden /><span>Accueil</span>
            </NavLink>
            {STEPS.map((s) => {
              const open = isUnlocked(s.n, journey);
              const done = s.done(journey);
              const inner = <>
                <span className="nav-num">{done ? <Check size={12} strokeWidth={3.5} aria-hidden /> : open ? s.n : <Lock size={11} aria-hidden />}</span>
                <span>{STEP_LABELS[s.n - 1]}</span>
              </>;
              return open ? (
                <NavLink key={s.n} to={s.to} className={({ isActive }) => `topnav-link step s${s.n} ${isActive ? "active" : ""} ${done ? "done" : ""}`}
                  aria-label={`Étape ${s.n} : ${s.title}${done ? " (terminée)" : ""}`}>{inner}</NavLink>
              ) : (
                <span key={s.n} className={`topnav-link step s${s.n} locked`} aria-disabled title={`Terminez d'abord l'étape ${s.n - 1}`}>{inner}</span>
              );
            })}
            <ResourcesMenu />
          </nav>
          <div className="topbar-actions">
            <button className="icon-round" onClick={() => setHelpOpen(true)} aria-label="Aide et glossaire" title="Aide & glossaire"><HelpCircle size={18} /></button>
            <div className="swatches" role="group" aria-label="Couleur du thème">
              {ACCENTS.map((a) => (
                <button key={a.key} className="swatch" style={{ background: a.swatch }} aria-pressed={accent === a.key}
                  title={a.label} aria-label={`Thème ${a.label}`} onClick={() => setAccent(a.key)} />
              ))}
            </div>
            <button className="icon-round" onClick={() => setMode(mode === "dark" ? "light" : "dark")}
              aria-label={mode === "dark" ? "Passer en mode clair" : "Passer en mode sombre"}>
              {mode === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </header>
      <main className="main">
        {metaError && (
          <div className="page" style={{ marginBottom: 16 }}>
            <Callout tone="critical">
              Serveur injoignable ({metaError}). Lancez : <code>python -m uvicorn backend.main:app --port 8000</code>
            </Callout>
          </div>
        )}
        <Suspense fallback={<div className="page"><Skeleton height={160} /><Skeleton height={320} /></div>}>
          <div key={pathname} className="route-enter">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/assistant" element={<Assistant />} />
              <Route path="/modeles" element={<Gate n={2}><Models /></Gate>} />
              <Route path="/reseau" element={<Gate n={3}><NetworkPage /></Gate>} />
              <Route path="/simulateur" element={<Gate n={4}><Simulator /></Gate>} />
              <Route path="/bilan" element={<Gate n={5}><Report /></Gate>} />
              <Route path="/historique" element={<HistoryPage />} />
              <Route path="/methode" element={<Method />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </div>
        </Suspense>
        <footer className="site-foot">
          {meta ? <>{meta.n_models} modèles · données du {new Date(meta.snapshot).toLocaleDateString("fr-FR")}</> : "…"} · MindShift 3.0 · GDSC ENET'Com
        </footer>
      </main>
      <HelpDrawer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </AppProvider>
  );
}

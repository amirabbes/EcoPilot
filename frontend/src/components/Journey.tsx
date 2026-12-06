import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, Building2, ClipboardCheck, Network, Sparkles, type LucideIcon } from "lucide-react";
import type { Journey } from "../context";

export type StepN = 1 | 2 | 3 | 4 | 5;

export interface Step {
  n: StepN;
  to: string;
  short: string;
  title: string;
  question: string;
  icon: LucideIcon;
  done: (j: Journey) => boolean;
}

/** Le parcours : chaque étape répond à une question et nourrit la suivante. */
export const STEPS: Step[] = [
  { n: 1, to: "/assistant", short: "Analyser", title: "Analyser une requête", question: "Quel modèle pour ma requête ?", icon: Sparkles, done: (j) => !!j.analysis },
  { n: 2, to: "/modeles", short: "Comparer", title: "Comparer les modèles", question: "Pourquoi ce modèle et pas un autre ?", icon: BarChart3, done: (j) => !!j.models },
  { n: 3, to: "/reseau", short: "Localiser", title: "Choisir où l'exécuter", question: "Dans quelle région cloud ?", icon: Network, done: (j) => !!j.network },
  { n: 4, to: "/simulateur", short: "Projeter", title: "Projeter pour mon organisation", question: "Combien puis-je économiser par an ?", icon: Building2, done: (j) => !!j.simulation },
  { n: 5, to: "/bilan", short: "Conclure", title: "Bilan & plan d'action", question: "Que dois-je faire maintenant ?", icon: ClipboardCheck, done: (j) => !!j.reportSeen },
];

/** Une étape s'ouvre quand la précédente est faite : le parcours se suit dans l'ordre. */
export function isUnlocked(n: StepN, j: Journey): boolean {
  return n === 1 || STEPS[n - 2].done(j);
}

/** Première étape à faire (ou la dernière si tout est fait). */
export function nextStep(j: Journey): Step {
  return STEPS.find((s) => !s.done(j)) ?? STEPS[STEPS.length - 1];
}

/** Bandeau coloré propre à chaque étape. */
export function PageBanner({ step, title, children, aside }: { step: StepN; title: string; children?: ReactNode; aside?: ReactNode }) {
  const s = STEPS[step - 1];
  const Icon = s.icon;
  return (
    <header className={`banner s${step}`}>
      <div className="banner-main">
        <div className="banner-icon"><Icon size={26} aria-hidden /></div>
        <div>
          <div className="banner-eyebrow">Étape {step} sur {STEPS.length} · {s.title}</div>
          <h1>{title}</h1>
          {children && <p>{children}</p>}
        </div>
      </div>
      {aside && <div className="banner-aside">{aside}</div>}
    </header>
  );
}

/** Carte « étape suivante » : explique le lien entre les pages et y conduit. */
export function NextStep({ step, to, why, cta }: { step: Exclude<StepN, 1>; to?: string; why: ReactNode; cta?: string }) {
  const s = STEPS[step - 1];
  const Icon = s.icon;
  return (
    <Link to={to ?? s.to} className={`next-step s${step}`}>
      <div className="banner-icon sm"><Icon size={20} aria-hidden /></div>
      <div className="next-body">
        <span className="next-eyebrow">Étape suivante · {step} sur {STEPS.length}</span>
        <b>{s.title}</b>
        <span className="next-why">{why}</span>
      </div>
      <span className="next-cta">{cta ?? "Continuer"} <ArrowRight size={17} aria-hidden /></span>
    </Link>
  );
}

/** Rappel de l'étape précédente, pour que l'utilisateur garde le fil. */
export function Recap({ step, children }: { step: Exclude<StepN, 5>; children: ReactNode }) {
  const s = STEPS[step - 1];
  return (
    <div className={`recap s${step}`}>
      <span className="recap-tag"><s.icon size={13} aria-hidden /> Étape {step}</span>
      <span>{children}</span>
    </div>
  );
}

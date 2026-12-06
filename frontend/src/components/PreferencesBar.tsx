import { ChevronDown, Droplets, Factory, Feather, Gauge, Rocket, Scale, SlidersHorizontal, Zap } from "lucide-react";
import type { ModeKey, PriorityKey } from "../api";
import { useApp } from "../context";
import { Badge, Field, InfoTip, Segmented, Toggle } from "./ui";

const MODES: { key: ModeKey; icon: typeof Feather; title: string; text: string }[] = [
  { key: "Éco", icon: Feather, title: "Économe", text: "Au moins 80 % de la qualité du meilleur modèle. Le plus sobre." },
  { key: "Équilibré", icon: Scale, title: "Équilibré", text: "Au moins 90 % de la qualité du meilleur. Recommandé." },
  { key: "Performance", icon: Rocket, title: "Qualité maximale", text: "Au moins 97 % de la qualité du meilleur." },
];
const PRIORITY_ICON: Record<PriorityKey, typeof Zap> = { "Équilibrée": Scale, "Énergie": Zap, "CO₂": Factory, "Eau": Droplets };

/** Réglages en langage clair, repliés par défaut : un nouvel utilisateur peut les ignorer. */
export default function PreferencesBar({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const { prefs, setPrefs } = useApp();
  const mode = MODES.find((m) => m.key === prefs.mode) ?? MODES[1];
  return (
    <details className="details" open={defaultOpen}>
      <summary>
        <span className="row" style={{ gap: 10 }}>
          <span className="icon-tile t-brand" style={{ width: 30, height: 30, borderRadius: 9 }}><SlidersHorizontal size={15} aria-hidden /></span>
          Réglages
          <span className="summary-pills">
            <Badge tone="brand">{mode.title}</Badge>
            <Badge>Priorité : {prefs.priority}</Badge>
            <Badge>Délai max. {prefs.latency_budget_s} s</Badge>
            {prefs.concise && <Badge>Réponses concises</Badge>}
          </span>
        </span>
        <ChevronDown size={18} className="chev" aria-hidden />
      </summary>
      <div className="details-body">
        <Field group label={<>Niveau de qualité exigé <InfoTip text="EcoPilot ne choisit que des modèles dont le score sur le benchmark de la tâche atteint ce pourcentage du meilleur score du marché." /></>}>
          <div className="choices">
            {MODES.map(({ key, icon: Icon, title, text }) => (
              <button key={key} type="button" className="choice" aria-pressed={prefs.mode === key} onClick={() => setPrefs({ mode: key })}>
                <b><Icon size={16} aria-hidden />{title}</b>
                <span>{text}</span>
              </button>
            ))}
          </div>
        </Field>
        <div className="row" style={{ gap: 28, alignItems: "flex-end" }}>
          <Field group label={<>Que voulez-vous réduire en priorité ? <InfoTip text="Pondère le choix entre énergie, émissions de CO₂ et consommation d'eau. « Équilibrée » donne le même poids aux trois." /></>}>
            <Segmented<PriorityKey>
              label="Priorité" value={prefs.priority} onChange={(priority) => setPrefs({ priority })}
              options={(["Équilibrée", "Énergie", "CO₂", "Eau"] as PriorityKey[]).map((p) => {
                const Icon = PRIORITY_ICON[p];
                return { value: p, label: <><Icon size={14} aria-hidden />{p === "Équilibrée" ? "Les trois" : p}</> };
              })}
            />
          </Field>
          <div style={{ width: 260 }}>
            <Field label={<>Délai de réponse maximal <InfoTip text="Temps au-delà duquel un modèle est jugé trop lent (mesuré au 95e percentile : 95 % des réponses arrivent avant)." /></>}
              hint={<span className="row" style={{ gap: 4 }}><Gauge size={13} aria-hidden />{prefs.latency_budget_s} s</span>}>
              <input type="range" min={5} max={300} step={5} value={prefs.latency_budget_s} aria-label="Délai maximal en secondes"
                onChange={(e) => setPrefs({ latency_budget_s: Number(e.target.value) })} />
            </Field>
          </div>
          <div style={{ paddingBottom: 8 }}>
            <Toggle checked={prefs.concise} onChange={(concise) => setPrefs({ concise })}
              label={<>Demander des réponses concises <InfoTip text="Ajoute une consigne de concision (environ 25 % de texte en moins). Gain réel : 8 à 17 % d'énergie." /></>} />
          </div>
        </div>
      </div>
    </details>
  );
}

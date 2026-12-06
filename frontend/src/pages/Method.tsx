import { useEffect, useMemo, useState } from "react";
import { FlaskConical } from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { api, type Results, type Row } from "../api";
import { useApp } from "../context";
import { num, pct } from "../format";
import { C, Legend } from "../components/charts";
import { Callout, Card, PageHead, Skeleton, Stat, Tabs } from "../components/ui";

type Tab = "gains" | "ablation" | "nlp" | "method";
const n = (r: Row, k: string) => Number(r[k] ?? NaN);
const mean = (rows: Row[], k: string) => rows.reduce((s, r) => s + n(r, k), 0) / Math.max(rows.length, 1);
const LANGS: Record<string, string> = { en: "Anglais", fr: "Français", ar: "Arabe", derja: "Derja", global: "Global" };

export default function Method() {
  const { meta, taskLabel } = useApp();
  const [res, setRes] = useState<Results | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("gains");
  useEffect(() => { api.results().then(setRes).catch((e: Error) => setError(e.message)); }, []);

  const eq = useMemo(() => (res?.gains ?? []).filter((g) => g["mode"] === res?.default_mode), [res]);
  const gainsChart = useMemo(() => eq.map((g) => ({
    task: taskLabel(String(g["tâche"])), a: n(g, "gain_énergie_vs_A"), b: n(g, "gain_énergie_vs_B"),
    choice: g["choix"], refB: g["réf_B"], q: n(g, "qualité_vs_meilleur"),
  })).sort((x, y) => y.a - x.a), [eq, taskLabel]);
  const ablation = useMemo(() => {
    const steps = [...new Set((res?.ablation ?? []).map((r) => String(r["étape"])))];
    return steps.map((s) => {
      const rows = (res?.ablation ?? []).filter((r) => r["étape"] === s);
      return { step: s, e: mean(rows, "gain_énergie_vs_A"), c: mean(rows, "gain_co2_vs_A"), w: mean(rows, "gain_eau_vs_A") };
    });
  }, [res]);

  if (error) return <div className="page"><Callout tone="critical">{error}</Callout></div>;
  if (!res) return <div className="page"><Skeleton height={120} /><Skeleton height={400} /></div>;
  if (!res.gains) {
    return <div className="page"><Callout tone="warning">Lancez d'abord <code>python -m scripts.evaluate</code> pour générer les résultats.</Callout></div>;
  }

  return (
    <div className="page">
      <PageHead eyebrow={<><FlaskConical size={14} aria-hidden /> Résultats & méthode</>} title="Des résultats mesurés et vérifiables"
        description={`Évaluation reproductible (python -m scripts.evaluate) sur le dernier instantané du dataset, mode ${res.default_mode} : chaque choix atteint au moins 90 % du meilleur score de sa tâche.`} />

      <div className="grid cols-4">
        <Card className="tight"><Stat label="Énergie économisée vs réf. A" value={pct(mean(eq, "gain_énergie_vs_A"))} /><span className="small subtle">{meta?.reference_model} pour tout</span></Card>
        <Card className="tight"><Stat label="CO₂ évité vs réf. A" value={pct(mean(eq, "gain_co2_vs_A"))} /></Card>
        <Card className="tight"><Stat label="Eau économisée vs réf. A" value={pct(mean(eq, "gain_eau_vs_A"))} /></Card>
        <Card className="tight"><Stat label="Énergie économisée vs réf. B" value={pct(mean(eq, "gain_énergie_vs_B"))} /><span className="small subtle">Meilleur modèle de chaque tâche</span></Card>
      </div>

      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { value: "gains", label: "Gains par tâche" }, { value: "ablation", label: "Ablation" },
        { value: "nlp", label: "Classifieur NLP" }, { value: "method", label: "Méthode & limites" },
      ]} />

      {tab === "gains" && (
        <Card title="Énergie économisée par requête, par tâche" subtitle="Deux références : la pratique actuelle (A) et le meilleur modèle de la tâche (B)">
          <Legend items={[{ label: `vs réf. A (${meta?.reference_model})`, color: C.s1 }, { label: "vs réf. B (meilleur de la tâche)", color: C.s2 }]} />
          <ResponsiveContainer width="100%" height={380}>
            <BarChart data={gainsChart} layout="vertical" margin={{ left: 20, right: 30 }} barGap={2} barCategoryGap="24%">
              <CartesianGrid stroke={C.grid} horizontal={false} />
              <XAxis type="number" domain={[0, 1]} tickFormatter={(v: number) => pct(v)} tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis} />
              <YAxis type="category" dataKey="task" width={170} tick={{ fill: C.ink2, fontSize: 12.5 }} stroke={C.axis} />
              <Tooltip cursor={{ fill: C.hover }} content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof gainsChart)[number];
                return <div className="chart-tip"><strong>{d.task}</strong>
                  <div className="kv"><span>Choix</span><b>{String(d.choice)}</b></div>
                  <div className="kv"><span>Qualité vs meilleur</span><b>{pct(d.q)}</b></div>
                  <div className="kv"><span>Gain vs réf. A</span><b>{pct(d.a)}</b></div>
                  <div className="kv"><span>Réf. B</span><b>{String(d.refB)}</b></div>
                  <div className="kv"><span>Gain vs réf. B</span><b>{pct(d.b)}</b></div></div>;
              }} />
              <Bar dataKey="a" fill={C.s1} radius={[0, 4, 4, 0]} isAnimationActive={false} />
              <Bar dataKey="b" fill={C.s2} radius={[0, 4, 4, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {tab === "ablation" && (
        <Card title="Contribution de chaque levier" subtitle="Gain moyen vs référence A sur les 8 tâches">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Étape</th><th className="num">Énergie</th><th className="num">CO₂</th><th className="num">Eau</th></tr></thead>
              <tbody>{ablation.map((a) => (
                <tr key={a.step}><td>{a.step}</td><td className="num">{pct(a.e, 1)}</td><td className="num">{pct(a.c, 1)}</td><td className="num">{pct(a.w, 1)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div style={{ marginTop: 14 }}>
            <Callout tone="info">
              Le levier principal est le choix du modèle. Le mode concis n'ajoute qu'environ 1 point : chez les modèles de raisonnement,
              le temps de réflexion (TTFT) pèse plus que la longueur de la réponse (gain réel de 8 à 17 % par modèle, pas 25 %).
            </Callout>
          </div>
        </Card>
      )}

      {tab === "nlp" && (
        <div className="stack" style={{ gap: 16 }}>
          <Card title="Classification de la tâche" subtitle="TF-IDF n-grammes de caractères (2-5) + signaux · validation croisée stratifiée 5 plis · 195 prompts (8 tâches × 4 langues)">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Modèle</th><th className="num">F1 macro</th><th className="num">Exactitude</th>
                  {["en", "fr", "ar", "derja"].map((l) => <th key={l} className="num">F1 {LANGS[l]}</th>)}<th className="num">ms / requête</th></tr></thead>
                <tbody>{(res.classifiers ?? []).map((c) => (
                  <tr key={String(c["modèle"])}><td><b>{String(c["modèle"])}</b></td>
                    <td className="num">{num(n(c, "f1_macro"), 3)}</td><td className="num">{num(n(c, "accuracy"), 3)}</td>
                    {["en", "fr", "ar", "derja"].map((l) => <td key={l} className="num">{num(n(c, `f1_${l}`), 3)}</td>)}
                    <td className="num">{num(n(c, "ms_par_requête"), 1)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
          <div className="grid cols-2">
            <Card title="Bout en bout : la qualité est-elle garantie ?" subtitle="La décision prise avec la tâche prédite atteint-elle le seuil de la vraie tâche ?">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Langue</th><th className="num">Tâche correcte</th><th className="num">Sans prudence</th><th className="num">Avec prudence</th></tr></thead>
                  <tbody>{(res.end_to_end ?? []).map((r) => (
                    <tr key={String(r["lang"])}><td><b>{LANGS[String(r["lang"])] ?? String(r["lang"])}</b></td>
                      <td className="num">{pct(n(r, "correct"))}</td>
                      <td className="num">{pct(n(r, "seuil_respecté_sans_prudence"))}</td>
                      <td className="num"><b>{pct(n(r, "seuil_respecté_avec_prudence"))}</b></td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
            <Card title="Choix du seuil de confiance" subtitle="Compromis entre qualité garantie et énergie économisée">
              <Legend items={[{ label: "Décisions qui respectent la qualité", color: C.s1, kind: "line" }, { label: "Énergie économisée vs réf. A", color: C.s2, kind: "line" }]} />
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={res.threshold_sweep ?? []} margin={{ top: 10, right: 16, bottom: 18, left: -6 }}>
                  <CartesianGrid stroke={C.grid} />
                  <XAxis dataKey="seuil_confiance" type="number" domain={[0, 0.8]} tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis}
                    label={{ value: "Seuil de confiance", position: "insideBottom", offset: -10, fill: C.ink2, fontSize: 12 }} />
                  <YAxis domain={[0.5, 1]} tickFormatter={(v: number) => pct(v)} tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis} />
                  <ReferenceLine x={meta?.confidence_threshold} stroke={C.ink2} strokeDasharray="4 4"
                    label={{ value: `Retenu : ${num(meta?.confidence_threshold, 2)}`, position: "insideTopRight", fill: C.ink2, fontSize: 11.5 }} />
                  <Tooltip formatter={(v, name) => [pct(Number(v), 1), name === "seuil_qualité_respecté" ? "Qualité respectée" : "Énergie économisée"]}
                    labelFormatter={(l) => `Seuil ${num(Number(l), 2)}`} />
                  <Line dataKey="seuil_qualité_respecté" stroke={C.s1} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: C.ring, fill: C.s1 }} isAnimationActive={false} />
                  <Line dataKey="gain_énergie_vs_A" stroke={C.s2} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: C.ring, fill: C.s2 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </Card>
          </div>
        </div>
      )}

      {tab === "method" && (
        <div className="grid cols-2">
          <Card title="Impact par requête" subtitle="Jegham et al. (2025), méthodologie source du dataset">
            <div className="formula">{`Énergie (Wh) = (TTFT + tokens / débit) / 3600
             × moyenne[ P_GPU·U_GPU(min|max) + P_hors·U_hors ] × PUE
CO₂ (g)      = Énergie × CIF
Eau (mL)     = Énergie / PUE × WUE_site + Énergie × WUE_source
Latence P95  = TTFT P95 + tokens / débit P5`}</div>
            <p className="small muted" style={{ marginTop: 10 }}>
              Vérification sur le dataset (ratio médian formule / dataset) : énergie {num(res.formula_check["energie_formule_vs_dataset"], 3)} ·
              CO₂ {num(res.formula_check["co2_formule_vs_dataset"], 3)} · eau {num(res.formula_check["eau_formule_vs_dataset"], 3)}
            </p>
          </Card>
          <Card title="Décision" subtitle="Optimisation sous contraintes">
            <div className="formula">{`min  impact relatif = Σ wᵢ · impactᵢ / impactᵢ(réf. A)
s.c. score(benchmark de la tâche) ≥ fraction × meilleur score
     latence P95 ≤ budget
fraction : Éco 0,80 · Équilibré 0,90 · Performance 0,97
           + 0,05 pour l'arabe et la derja`}</div>
            <p className="small muted" style={{ marginTop: 10 }}>
              Règle de prudence : si la confiance du classifieur est &lt; {num(meta?.confidence_threshold, 2)}, le modèle doit aussi atteindre
              le seuil sur chaque tâche plausible (80 % de probabilité cumulée).
            </p>
          </Card>
          <Card title="Couverture des benchmarks" subtitle="% des modèles du dernier instantané ayant un score">
            <div className="stack-sm">
              {Object.entries(res.coverage).map(([k, v]) => (
                <div key={k} className="bar-cell"><span style={{ width: 110 }} className="small">{k}</span>
                  <div className="bar"><span style={{ width: `${v}%` }} /></div><span className="small tabular" style={{ width: 44, textAlign: "right" }}>{num(v)} %</span></div>
              ))}
            </div>
          </Card>
          <Card title="Routage réseau (étape 3)" subtitle="Graphe ville → région cloud → modèle, plus court chemin sous contraintes">
            <div className="formula">{`CO₂ du chemin (g) = Énergie (Wh) × intensité du réseau de la région (g/kWh) / 1000
délai du chemin   = latence P95 du modèle + aller-retour réseau estimé
aller-retour (ms) ≈ 2 × distance × 1,6 / 200 + 4
min  impact relatif du chemin
s.c. qualité ≥ seuil · délai ≤ budget · région dans la zone autorisée
secours : meilleur chemin chez un autre fournisseur`}</div>
            <p className="small muted" style={{ marginTop: 10 }}>
              Source : Google Cloud, dépôt region-carbon-info (2024, licence Apache 2.0). Sur un graphe à deux sauts, l'énumération des chemins
              donne le même optimum que l'algorithme de Dijkstra utilisé par OSPF.
            </p>
          </Card>
          <Card title="Perspectives" subtitle="Vers la version déployée">
            <ul className="clean small">
              <li><b>Passerelle compatible OpenAI</b> : les entreprises changent seulement l'adresse de leur API ; chaque requête est routée automatiquement, avec la route de secours en cas d'erreur.</li>
              <li><b>Routage adaptatif par bandit contextuel</b> : une fois les modèles réellement appelés, ajuster le choix avec les délais et pannes mesurés et les avis 👍/👎 déjà collectés. L'exploration reste limitée aux chemins admissibles, pour ne jamais dégrader la qualité.</li>
              <li><b>Intensité carbone en temps réel</b> : décaler les traitements non urgents vers les heures où le réseau électrique est le moins carboné.</li>
              <li><b>Agents IA</b> : un agent appelle un modèle des dizaines de fois par tâche ; router chaque appel multiplie les économies.</li>
            </ul>
          </Card>
          <Card title="Limites">
            <ul className="clean small">
              <li>Les benchmarks mesurent surtout l'anglais : la qualité en arabe et en derja est approchée par un seuil plus strict.</li>
              <li>Les impacts excluent les GPU inactifs et la fabrication du matériel (Scope 3) ; batch fixé à 8.</li>
              <li>Le mode concis est extrapolé par la formule (α = 0,75) ; son effet sur la qualité n'est pas mesuré.</li>
              <li>Classifieur entraîné sur 195 prompts écrits par l'équipe, enrichi ensuite par les corrections des utilisateurs.</li>
              <li>Intensité carbone par région : moyenne annuelle 2024 (émissions opérationnelles) ; les régions Azure et AWS reprennent la valeur du même réseau électrique. L'eau et le PUE ne sont pas publiés par région.</li>
              <li>La disponibilité d'un modèle dans une région n'est pas dans les données : elle doit être vérifiée chez le fournisseur.</li>
              <li>Le délai réseau est estimé par la distance (fibre ~200 km/ms, détour ×1,6), pas mesuré.</li>
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}

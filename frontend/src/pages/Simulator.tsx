import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Car, Droplets, Factory, Home, MapPin, Network, Save, Trash2, Upload, Waves, Zap } from "lucide-react";
import { api, type LangKey, type LengthKey, type Scenario, type SimulationParams, type SimulationResult, type TaskKey } from "../api";
import { useApp, useDebounced } from "../context";
import { compact, date, LANG_FLAGS, LENGTH_LABELS, num, pct, smart } from "../format";
import PreferencesBar from "../components/PreferencesBar";
import { C, Legend } from "../components/charts";
import { Callout, Card, Empty, Field, Metric, Select, Skeleton } from "../components/ui";
import { NextStep, PageBanner, Recap } from "../components/Journey";

const DEFAULT_TASK_MIX: Record<TaskKey, number> = {
  general: 35, code: 20, instructions: 15, science: 8, math: 5, long_context: 7, agentic: 5, vision: 5,
};
const VOLUME_PRESETS = [{ v: 5_000, l: "PME" }, { v: 50_000, l: "ETI" }, { v: 1_000_000, l: "Grand groupe" }];

export default function Simulator() {
  const { meta, prefs, toast, taskLabel, journey, setJourney } = useApp();
  // Reprend la dernière projection, sinon la langue de la requête de l'étape 1.
  const last = journey.simulation?.params;
  const [volume, setVolume] = useState(last?.volume_per_day ?? 50_000);
  const [lang, setLang] = useState<LangKey>(last?.lang ?? journey.analysis?.lang ?? "fr");
  const [taskMix, setTaskMix] = useState<Record<TaskKey, number>>(
    last ? ({ ...Object.fromEntries(Object.keys(DEFAULT_TASK_MIX).map((k) => [k, 0])), ...last.task_mix } as Record<TaskKey, number>) : DEFAULT_TASK_MIX);
  const [lengthMix, setLengthMix] = useState<Record<LengthKey, number>>(last?.length_mix ?? { Short: 70, Medium: 25, Long: 5 });
  const [budgetCo2, setBudgetCo2] = useState<number | null>(null);
  const [budgetWater, setBudgetWater] = useState<number | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [name, setName] = useState("");

  const params: SimulationParams = useMemo(
    () => ({ ...prefs, volume_per_day: volume, lang, task_mix: taskMix, length_mix: lengthMix }),
    [prefs, volume, lang, taskMix, lengthMix],
  );
  const debounced = useDebounced(params, 300);

  useEffect(() => {
    let alive = true;
    setError(null);
    api.simulate(debounced).then((r) => {
      if (!alive) return;
      setResult(r);
      setJourney({ simulation: { params: debounced, result: r } });
    }).catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, [debounced, setJourney]);

  useEffect(() => { api.scenarios().then(setScenarios).catch(() => undefined); }, []);

  // Budgets par défaut : 30 % de l'impact actuel (objectif de réduction ambitieux).
  useEffect(() => {
    if (result && budgetCo2 === null) setBudgetCo2(Math.round(result.baseline.co2_t * 0.3 * 10) / 10);
    if (result && budgetWater === null) setBudgetWater(Math.round(result.baseline.water_kl * 0.3));
  }, [result, budgetCo2, budgetWater]);

  const taskTotal = Object.values(taskMix).reduce((a, b) => a + b, 0);
  const lengthTotal = Object.values(lengthMix).reduce((a, b) => a + b, 0);

  const save = async () => {
    const s = await api.saveScenario(name.trim() || `Scénario ${scenarios.length + 1}`, params);
    setScenarios((prev) => [s, ...prev]);
    setName("");
    toast("Scénario enregistré");
  };
  const load = (s: Scenario) => {
    setVolume(s.params.volume_per_day);
    setLang(s.params.lang);
    setTaskMix({ ...DEFAULT_TASK_MIX, ...Object.fromEntries(Object.keys(DEFAULT_TASK_MIX).map((k) => [k, 0])), ...s.params.task_mix } as Record<TaskKey, number>);
    setLengthMix(s.params.length_mix);
    toast(`Scénario « ${s.name} » chargé`);
  };
  const remove = async (id: number) => {
    await api.deleteScenario(id);
    setScenarios((prev) => prev.filter((s) => s.id !== id));
  };

  const chart = result ? [
    { k: "Énergie", base: 1, eco: 1 - result.gain.energy_mwh, baseV: `${num(result.baseline.energy_mwh, 1)} MWh`, ecoV: `${num(result.ecopilot.energy_mwh, 1)} MWh`, g: result.gain.energy_mwh },
    { k: "CO₂", base: 1, eco: 1 - result.gain.co2_t, baseV: `${num(result.baseline.co2_t, 1)} t`, ecoV: `${num(result.ecopilot.co2_t, 1)} t`, g: result.gain.co2_t },
    { k: "Eau", base: 1, eco: 1 - result.gain.water_kl, baseV: `${num(result.baseline.water_kl, 0)} kL`, ecoV: `${num(result.ecopilot.water_kl, 0)} kL`, g: result.gain.water_kl },
  ] : [];

  const policy = useMemo(() => {
    if (!result) return [];
    const byTask = new Map<string, Partial<Record<LengthKey, { model: string; net: string }>>>();
    for (const p of result.policy) {
      const net = p.net_region ? `${p.net_model === p.model ? "" : p.net_model + " · "}${p.net_region.split(" (")[0]}` : "";
      byTask.set(p.task, { ...(byTask.get(p.task) ?? {}), [p.length]: { model: p.model, net } });
    }
    return [...byTask.entries()];
  }, [result]);

  return (
    <div className="page">
      <PageBanner step={4} title="Combien votre organisation peut-elle économiser ?">
        Une année tout sur {meta?.reference_model ?? "GPT-5 (high)"} contre une année avec EcoPilot.
      </PageBanner>
      {journey.models ? (
        <Recap step={2}>
          En {journey.models.task_label.toLowerCase()}, seuls <b>{journey.models.feasible} modèles sur {journey.models.n}</b> atteignent la qualité exigée ;
          {" "}<b>{journey.models.choice}</b> est le plus sobre. Ici, la même logique est appliquée à chaque type de requête de votre organisation.
        </Recap>
      ) : journey.analysis && (
        <Recap step={1}>Votre requête a été routée vers <b>{journey.analysis.model}</b>. Ici, la même logique est appliquée à toutes vos requêtes.</Recap>
      )}
      {journey.network && (
        <Recap step={3}>Depuis {journey.network.origin_label}, la route la plus sobre passe par{" "}
          <b>{journey.network.choosable ? `${journey.network.city} (${journey.network.provider})` : `le réseau ${journey.network.provider}`}</b>.
          La projection ci-dessous applique aussi ce choix de région à chaque type de requête.</Recap>
      )}
      <PreferencesBar />

      <div className="grid split-side">
        {/* ---------------- paramètres */}
        <div className="stack" style={{ gap: 16 }}>
          <Card title="Organisation">
            <div className="stack">
              <Field label="Requêtes par jour" hint={`${compact(volume * 365)} / an`}>
                <input className="input tabular" type="number" min={100} step={1000} value={volume}
                  onChange={(e) => setVolume(Math.max(1, Number(e.target.value) || 0))} />
              </Field>
              <div className="row">
                {VOLUME_PRESETS.map((p) => (
                  <button key={p.v} className="chip" onClick={() => setVolume(p.v)}>{p.l} · {compact(p.v)}/j</button>
                ))}
              </div>
              <Field label="Langue dominante des utilisateurs">
                <Select<LangKey> value={lang} onChange={setLang}
                  options={(meta?.languages ?? []).map((l) => ({ value: l.key, label: `${LANG_FLAGS[l.key]} · ${l.label}` }))} />
              </Field>
            </div>
          </Card>

          <Card title="Répartition des requêtes" subtitle="Les parts sont renormalisées à 100 %.">
            <div className="stack">
              {(meta?.tasks ?? []).map((t) => (
                <Field key={t.key} label={t.label} hint={pct(taskTotal ? taskMix[t.key] / taskTotal : 0)}>
                  <input type="range" min={0} max={100} value={taskMix[t.key]} aria-label={`Part ${t.label}`}
                    onChange={(e) => setTaskMix((m) => ({ ...m, [t.key]: Number(e.target.value) }))} />
                </Field>
              ))}
              <hr style={{ border: 0, borderTop: "1px solid var(--border)", margin: "4px 0" }} />
              <span className="small subtle">Longueur des réponses (Hoxha et al., 2025 : 70 / 25 / 5)</span>
              {(["Short", "Medium", "Long"] as LengthKey[]).map((l) => (
                <Field key={l} label={LENGTH_LABELS[l]} hint={pct(lengthTotal ? lengthMix[l] / lengthTotal : 0)}>
                  <input type="range" min={0} max={100} value={lengthMix[l]} aria-label={`Part réponses ${LENGTH_LABELS[l]}`}
                    onChange={(e) => setLengthMix((m) => ({ ...m, [l]: Number(e.target.value) }))} />
                </Field>
              ))}
            </div>
          </Card>

          <Card title="Scénarios enregistrés">
            <div className="stack">
              <div className="row" style={{ flexWrap: "nowrap" }}>
                <input className="input" placeholder="Nom du scénario" value={name} onChange={(e) => setName(e.target.value)} />
                <button className="btn btn-primary" onClick={save}><Save size={15} aria-hidden />Enregistrer</button>
              </div>
              {scenarios.length === 0 && <span className="small subtle">Aucun scénario pour l'instant.</span>}
              {scenarios.map((s) => (
                <div key={s.id} className="row-between" style={{ padding: "8px 0", borderTop: "1px solid var(--border)" }}>
                  <div className="stack-sm" style={{ gap: 0 }}>
                    <b>{s.name}</b>
                    <span className="small subtle">{date(s.created_at)} · {compact(s.params.volume_per_day)}/j · {s.params.mode} · −{pct(s.result.gain.energy_mwh)} d'énergie</span>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => load(s)} aria-label={`Charger ${s.name}`}><Upload size={14} /></button>
                    <button className="btn btn-danger btn-sm" onClick={() => remove(s.id)} aria-label={`Supprimer ${s.name}`}><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* ---------------- résultats */}
        <div className="stack" style={{ gap: 16 }}>
          {error && <Callout tone="critical">{error}</Callout>}
          {!result ? <Skeleton height={420} /> : (
            <>
              <div className="grid cols-3">
                <Card className="tight"><Metric kind="energy" icon={<Zap size={18} />} label="Énergie par an avec EcoPilot" value={`${num(result.ecopilot.energy_mwh, 1)} MWh`}
                  sub={<span className="delta-good strong">−{pct(result.gain.energy_mwh)} · {num(result.saved.energy_mwh, 1)} MWh économisés</span>} /></Card>
                <Card className="tight"><Metric kind="co2" icon={<Factory size={18} />} label="CO₂ par an avec EcoPilot" value={`${num(result.ecopilot.co2_t, 1)} t`}
                  sub={<span className="delta-good strong">−{pct(result.gain.co2_t)} · {num(result.saved.co2_t, 1)} t évitées</span>} /></Card>
                <Card className="tight"><Metric kind="water" icon={<Droplets size={18} />} label="Eau par an avec EcoPilot" value={`${num(result.ecopilot.water_kl, 0)} kL`}
                  sub={<span className="delta-good strong">−{pct(result.gain.water_kl)} · {num(result.saved.water_kl, 0)} kL économisés</span>} /></Card>
              </div>

              {result.network && (
                <section className="card s3 net-sim">
                  <div className="row-between">
                    <h3 className="row" style={{ gap: 8 }}><span className="banner-icon sm"><Network size={17} aria-hidden /></span>
                      En plus, choisir la région cloud (étape 3)</h3>
                    <span className="small subtle">Depuis {result.network.origin_label} · zone : {result.network.zone === "all" ? "toutes régions" : result.network.zone === "ue" ? "UE" : "Europe"}</span>
                  </div>
                  <div className="grid cols-3">
                    <div className="tile"><span className="small muted">CO₂ par an, modèle + région</span>
                      <b className="stat-value tabular">{num(result.network.co2_t, 2)} t</b>
                      <span className="small"><span className="delta-good strong">−{pct(result.network.gain.co2_t)}</span> <span className="subtle">vs sans EcoPilot (au lieu de −{pct(result.gain.co2_t)})</span></span></div>
                    <div className="tile"><span className="small muted">CO₂ évité en plus grâce à la région</span>
                      <b className="stat-value tabular">{num(result.network.extra_saved.co2_t, 1)} t/an</b>
                      <span className="small subtle">soit {num(result.network.extra_cars, 1)} voitures de plus retirées un an</span></div>
                    <div className="tile"><span className="small muted">Énergie et eau</span>
                      <b className="stat-value tabular">{result.network.extra_saved.energy_mwh >= 0 ? "−" : "+"}{num(Math.abs(result.network.extra_saved.energy_mwh), 1)} MWh</b>
                      <span className="small subtle">{result.network.extra_saved.water_kl >= 0 ? "−" : "+"}{num(Math.abs(result.network.extra_saved.water_kl))} kL d'eau</span></div>
                  </div>
                </section>
              )}

              <Card title="Ce que représente l'économie annuelle">
                <div className="grid cols-4">
                  <Metric kind="energy" icon={<Home size={18} />} label="Foyers alimentés un an" value={num(result.equivalences.households)} />
                  <Metric kind="co2" icon={<Car size={18} />} label="Voitures retirées un an" value={num(result.equivalences.cars)} />
                  <Metric kind="water" icon={<Waves size={18} />} label="Piscines olympiques" value={smart(result.equivalences.pools)} />
                  <Metric kind="water" icon={<Droplets size={18} />} label="Personnes en eau potable, un an" value={num(result.equivalences.people_water)} />
                </div>
              </Card>

              <div className="grid cols-2">
                <Card title="Impact annuel indexé" subtitle="Sans EcoPilot = 100 %">
                  <Legend items={[{ label: `Sans EcoPilot (${meta?.reference_model ?? "réf. A"})`, color: C.muted }, { label: "Avec EcoPilot", color: C.s1 }]} />
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={chart} margin={{ top: 22, right: 8, bottom: 0, left: -10 }} barGap={2} barCategoryGap="22%" maxBarSize={56}>
                      <CartesianGrid stroke={C.grid} vertical={false} />
                      <XAxis dataKey="k" tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis} />
                      <YAxis tickFormatter={(v: number) => pct(v)} tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis} domain={[0, 1]} />
                      <Tooltip cursor={{ fill: C.hover }} content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload as (typeof chart)[number];
                        return <div className="chart-tip"><strong>{d.k}</strong>
                          <div className="kv"><span>Sans EcoPilot</span><b>{d.baseV}</b></div>
                          <div className="kv"><span>Avec EcoPilot</span><b>{d.ecoV}</b></div>
                          <div className="kv"><span>Économie</span><b>{pct(d.g)}</b></div></div>;
                      }} />
                      <Bar dataKey="base" fill={C.muted} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      <Bar dataKey="eco" fill={C.s1} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        <LabelList dataKey="g" content={(p) => {
                          const { x = 0, y = 0, width = 0, value } = p as { x?: number; y?: number; width?: number; value?: number };
                          return <text x={Number(x) + Number(width) / 2} y={Number(y) - 6} textAnchor="middle" fill={C.ink} fontSize={12} fontWeight={650}>−{pct(Number(value))}</text>;
                        }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </Card>

                <Card title="Budget environnemental annuel" subtitle="Paradoxe de Jevons : un gain par requête ne suffit pas si le volume explose.">
                  <div className="stack">
                    <div className="grid cols-2">
                      <Field label="Budget CO₂ (t/an)">
                        <input className="input tabular" type="number" min={0} step={0.5} value={budgetCo2 ?? ""} onChange={(e) => setBudgetCo2(Number(e.target.value))} />
                      </Field>
                      <Field label="Budget eau (kL/an)">
                        <input className="input tabular" type="number" min={0} step={10} value={budgetWater ?? ""} onChange={(e) => setBudgetWater(Number(e.target.value))} />
                      </Field>
                    </div>
                    {budgetCo2 !== null && (result.ecopilot.co2_t <= budgetCo2
                      ? <Callout tone="good">CO₂ : {num(result.ecopilot.co2_t, 1)} t ≤ budget de {num(budgetCo2, 1)} t</Callout>
                      : <Callout tone="critical">CO₂ : {num(result.ecopilot.co2_t, 1)} t &gt; budget de {num(budgetCo2, 1)} t. Passez en mode Éco ou activez les réponses concises.</Callout>)}
                    {budgetWater !== null && (result.ecopilot.water_kl <= budgetWater
                      ? <Callout tone="good">Eau : {num(result.ecopilot.water_kl)} kL ≤ budget de {num(budgetWater)} kL</Callout>
                      : <Callout tone="critical">Eau : {num(result.ecopilot.water_kl)} kL &gt; budget de {num(budgetWater)} kL. Essayez la priorité « Eau ».</Callout>)}
                  </div>
                </Card>
              </div>

              <Card title="Politique de routage par tâche" subtitle="Modèle choisi pour chaque type de requête et chaque longueur de réponse ; en rose, la route conseillée avec le choix de la région (étape 3).">
                {policy.length === 0 ? <Empty title="Aucune tâche sélectionnée" /> : (
                  <div className="table-wrap">
                    <table className="table table-wrap-cells">
                      <thead><tr><th>Tâche</th>{(["Short", "Medium", "Long"] as LengthKey[]).map((l) => <th key={l}>Réponse {LENGTH_LABELS[l].toLowerCase()}</th>)}</tr></thead>
                      <tbody>
                        {policy.map(([task, byLen]) => (
                          <tr key={task}>
                            <td><b>{taskLabel(task)}</b></td>
                            {(["Short", "Medium", "Long"] as LengthKey[]).map((l) => {
                              const c = byLen[l];
                              return <td key={l}>{c ? <>{c.model}{c.net && <span className="net-cell"><MapPin size={11} aria-hidden /> {c.net}</span>}</> : <span className="subtle">—</span>}</td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
      {result && (
        <NextStep step={5} cta="Voir mon bilan"
          why={<>Recommandation, <b>−{pct(result.gain.energy_mwh)}</b> d'énergie par an et plan d'action.</>} />
      )}
    </div>
  );
}

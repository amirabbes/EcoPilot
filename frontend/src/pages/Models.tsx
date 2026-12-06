import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type LangKey, type LengthKey, type RouteResult, type TaskKey } from "../api";
import { useApp, useDebounced } from "../context";
import { LANG_FLAGS, LENGTH_LABELS, num, pct, smart } from "../format";
import PreferencesBar from "../components/PreferencesBar";
import { CarbonWaterChart, ParetoChart } from "../components/charts";
import ModelTable from "../components/ModelTable";
import { Callout, Card, Field, Select, Skeleton, Stat } from "../components/ui";
import { NextStep, PageBanner, Recap } from "../components/Journey";

export default function Models() {
  const { meta, prefs, journey, setJourney } = useApp();
  const [params] = useSearchParams();
  // Reprend la requête de l'étape 1 (lien « Comparer les modèles » ou parcours mémorisé).
  const a = journey.analysis;
  const [task, setTask] = useState<TaskKey>((params.get("task") as TaskKey) ?? a?.task ?? "code");
  const [length, setLength] = useState<LengthKey | null>((params.get("length") as LengthKey) ?? a?.length ?? null);
  const [lang, setLang] = useState<LangKey>((params.get("lang") as LangKey) ?? a?.lang ?? "fr");
  const [data, setData] = useState<RouteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const query = useDebounced({ task, length, lang, prefs }, 200);

  useEffect(() => {
    let alive = true;
    setError(null);
    api.models({ ...query.prefs, task: query.task, length: query.length, lang: query.lang })
      .then((r) => alive && setData(r))
      .catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, [query]);

  const refName = meta?.reference_model ?? "GPT-5 (high)";
  const feasible = data?.candidates.filter((c) => c.feasible).length ?? 0;

  useEffect(() => {
    if (!data) return;
    setJourney({ models: {
      task: data.task, task_label: data.task_label, length: data.length, n: data.candidates.length,
      feasible: data.candidates.filter((c) => c.feasible).length, choice: data.choice?.model ?? null,
      energy_saving: data.savings_vs_a?.energy ?? null,
    } });
  }, [data, setJourney]);

  return (
    <div className="page">
      <PageBanner step={2} title="Pourquoi ce modèle et pas un autre ?">
        {meta?.n_models ?? "…"} modèles comparés : le plus sobre parmi ceux qui atteignent la qualité.
      </PageBanner>
      {a && (
        <Recap step={1}>
          Pour votre requête « {a.prompt.length > 70 ? a.prompt.slice(0, 70) + "…" : a.prompt} », EcoPilot a recommandé <b>{a.model}</b> ({a.task_label}).
          {a.task !== task && <> Vous regardez maintenant une autre tâche : <button className="btn btn-ghost btn-sm" onClick={() => { setTask(a.task); setLength(a.length); setLang(a.lang); }}>Revenir à ma requête</button></>}
        </Recap>
      )}
      <div className="card tight">
        <div className="prefs">
          <Field label="Tâche">
            <Select<TaskKey> value={task} onChange={(t) => { setTask(t); setLength(null); }}
              options={(meta?.tasks ?? []).map((t) => ({ value: t.key, label: `${t.label} — ${t.benchmark_label}` }))} />
          </Field>
          <Field label="Longueur de réponse">
            <Select<LengthKey> value={length ?? data?.length ?? "Medium"} onChange={setLength}
              options={(meta?.lengths ?? []).map((l) => ({ value: l.key, label: `${LENGTH_LABELS[l.key]} (~${num(l.output_tokens)} tokens)` }))} />
          </Field>
          <Field label="Langue">
            <Select<LangKey> value={lang} onChange={setLang}
              options={(meta?.languages ?? []).map((l) => ({ value: l.key, label: `${LANG_FLAGS[l.key]} · ${l.label}` }))} />
          </Field>
        </div>
      </div>
      <PreferencesBar />

      {error && <Callout tone="critical">{error}</Callout>}
      {!data ? (
        <div className="grid cols-2"><Skeleton height={380} /><Skeleton height={380} /></div>
      ) : (
        <>
          <div className="grid cols-4">
            <Card className="tight"><Stat label="Modèles évalués" value={data.candidates.length} /></Card>
            <Card className="tight"><Stat label="Admissibles (qualité + latence)" value={feasible} /></Card>
            <Card className="tight"><Stat label={`Seuil ${data.benchmark_label}`} value={num(data.threshold, 1)} /><span className="small subtle">{pct(data.quality_fraction)} du meilleur ({num(data.best_score)})</span></Card>
            <Card className="tight">
              <Stat label="Choix EcoPilot" size="sm" value={data.choice?.model ?? "Aucun"}
                delta={data.choice ? `${pct(data.savings_vs_a?.energy)} d'énergie vs réf. A` : undefined} />
              {data.choice && <span className="small subtle">{smart(data.choice.energy_wh)} Wh · {num(data.choice.latency_p95)} s P95</span>}
            </Card>
          </div>
          {data.notes.map((n) => <Callout key={n} tone="warning">{n}</Callout>)}
          <div className="grid cols-2">
            <Card title="Frontière de Pareto qualité – impact" subtitle="Les modèles bleus ne sont dominés par aucun autre : impossible d'être à la fois meilleur et plus sobre.">
              <ParetoChart result={data} refModel={refName} />
            </Card>
            <Card title="Plan carbone – eau" subtitle="Le CO₂ dépend du mix électrique (CIF) ; l'eau du refroidissement (WUE) et de la production d'électricité.">
              <CarbonWaterChart result={data} refModel={refName} />
            </Card>
          </div>
          <Card title="Classement" subtitle="Cliquez sur un en-tête pour trier. Impact relatif = moyenne pondérée énergie / CO₂ / eau rapportée à la référence A.">
            <ModelTable rows={data.candidates} benchLabel={data.benchmark_label} />
          </Card>
          <NextStep step={3} to={`/reseau?task=${data.task}&length=${data.length}&lang=${lang}`} cta="Choisir la région"
            why={<>Le même modèle émet jusqu'à <b>100× moins de CO₂</b> selon sa région cloud.</>} />
        </>
      )}
    </div>
  );
}

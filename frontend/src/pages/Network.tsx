import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowRight, BrainCircuit, ChevronDown, LifeBuoy, MapPin, Network, Router, Server, ShieldCheck, Timer } from "lucide-react";
import { api, type LangKey, type LengthKey, type NetworkPath, type NetworkResult, type OriginKey, type RegionsInfo, type TaskKey, type ZoneKey } from "../api";
import { useApp, useDebounced } from "../context";
import { LANG_FLAGS, LENGTH_LABELS, num, pct, smart } from "../format";
import PreferencesBar from "../components/PreferencesBar";
import NetworkGraph, { gridColor } from "../components/NetworkGraph";
import { Badge, Callout, Card, Field, InfoTip, Segmented, Select, Skeleton } from "../components/ui";
import { NextStep, PageBanner, Recap } from "../components/Journey";

const ZONE_SHORT: Record<ZoneKey, string> = { all: "Partout", europe: "Europe", ue: "UE seulement" };

function Hop({ icon, title, sub, tone }: { icon: React.ReactNode; title: string; sub: string; tone?: string }) {
  return (
    <div className={`hop ${tone ?? ""}`}>
      <span className="hop-icon">{icon}</span>
      <div><b>{title}</b><span className="small subtle">{sub}</span></div>
    </div>
  );
}

function RouteLine({ p, origin }: { p: NetworkPath; origin: string }) {
  return (
    <div className="route-line">
      <Hop icon={<MapPin size={16} aria-hidden />} title={origin} sub="Vos utilisateurs" />
      <span className="hop-link"><span>{p.rtt_ms != null ? `≈ ${num(p.rtt_ms)} ms` : "réseau du fournisseur"}</span></span>
      <Hop icon={<Server size={16} aria-hidden />} title={p.choosable ? `${p.city} (${p.country})` : `Réseau ${p.provider}`}
        sub={p.choosable ? `${p.provider} · ${p.region} · ${num(p.grid_g_kwh)} gCO₂/kWh` : "région non choisie"} tone="region" />
      <span className="hop-link"><span>{num(p.latency_model)} s P95</span></span>
      <Hop icon={<BrainCircuit size={16} aria-hidden />} title={p.model} sub={`Score ${num(p.score)}`} tone="model" />
    </div>
  );
}

export default function NetworkPage() {
  const { meta, prefs, setPrefs, journey, setJourney } = useApp();
  const [params] = useSearchParams();
  const a = journey.analysis;
  const [task, setTask] = useState<TaskKey>((params.get("task") as TaskKey) ?? journey.models?.task ?? a?.task ?? "code");
  const [length, setLength] = useState<LengthKey | null>((params.get("length") as LengthKey) ?? journey.models?.length ?? a?.length ?? null);
  const [lang, setLang] = useState<LangKey>((params.get("lang") as LangKey) ?? a?.lang ?? "fr");
  const [info, setInfo] = useState<RegionsInfo | null>(null);
  const [data, setData] = useState<NetworkResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const query = useDebounced({ task, length, lang, prefs }, 200);

  useEffect(() => { api.regions().then(setInfo).catch(() => undefined); }, []);
  useEffect(() => {
    let alive = true;
    setError(null);
    api.network({ ...query.prefs, task: query.task, length: query.length, lang: query.lang })
      .then((r) => alive && setData(r))
      .catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, [query, attempt]);

  useEffect(() => {
    const b = data?.best;
    if (!data || !b) return;
    setJourney({ network: {
      task: data.task, task_label: data.task_label, origin_label: data.origin_label, zone_label: data.zone_label,
      model: b.model, provider: b.provider, region: b.region, city: b.city, country: b.country, choosable: b.choosable,
      grid_g_kwh: b.grid_g_kwh, rtt_ms: b.rtt_ms, co2_saving_vs_a: b.co2_saving_vs_a,
      co2_saving_vs_default: data.base_choice ? 1 - b.C / data.base_choice.C : 0,
      base_model: data.base_choice?.model ?? null, backup: data.backup ? `${data.backup.model} · ${data.backup.city}` : null,
    } });
  }, [data, setJourney]);

  const best = data?.best;
  const base = data?.base_choice;
  const sameDiffers = data?.same_model && best && data.same_model.region_id !== best.region_id;

  return (
    <div className="page">
      <PageBanner step={3} title="Où exécuter votre requête ?">
        Le chemin le plus sobre de votre ville à la région cloud, comme un routeur télécom.
      </PageBanner>
      {journey.models ? (
        <Recap step={2}>En {journey.models.task_label.toLowerCase()}, <b>{journey.models.choice ?? "aucun modèle"}</b> était le modèle le plus sobre.
          Reste à choisir <b>où</b> l'exécuter.</Recap>
      ) : a && (
        <Recap step={1}>Votre requête a été routée vers <b>{a.model}</b>. Reste à choisir <b>où</b> l'exécuter.</Recap>
      )}

      <div className="card tight">
        <div className="prefs net-prefs">
          <Field label="Tâche">
            <Select<TaskKey> value={task} onChange={(t) => { setTask(t); setLength(null); }}
              options={(meta?.tasks ?? []).map((t) => ({ value: t.key, label: t.label }))} />
          </Field>
          <Field label="Longueur de réponse">
            <Select<LengthKey> value={length ?? data?.length ?? "Medium"} onChange={setLength}
              options={(meta?.lengths ?? []).map((l) => ({ value: l.key, label: LENGTH_LABELS[l.key] }))} />
          </Field>
          <Field label="Langue">
            <Select<LangKey> value={lang} onChange={setLang}
              options={(meta?.languages ?? []).map((l) => ({ value: l.key, label: `${LANG_FLAGS[l.key]} · ${l.label}` }))} />
          </Field>
          <Field label="Ville de vos utilisateurs">
            <Select<OriginKey> value={prefs.origin} onChange={(origin) => setPrefs({ origin })}
              options={(info?.origins ?? [{ key: "tunis", label: "Tunis" }]).map((o) => ({ value: o.key, label: o.label }))} />
          </Field>
          <Field label={<span>Où vos données peuvent aller <InfoTip text="Résidence des données : si une loi ou un contrat l'impose, EcoPilot n'utilise que les régions de la zone autorisée. Les fournisseurs qui ne publient pas leur région sont alors exclus." /></span>} group>
            <Segmented<ZoneKey> label="Zone des données" value={prefs.zone} onChange={(zone) => setPrefs({ zone })}
              options={(["all", "europe", "ue"] as ZoneKey[]).map((z) => ({ value: z, label: ZONE_SHORT[z] }))} />
          </Field>
        </div>
      </div>
      <PreferencesBar />

      {error && (
        <Callout tone="critical">
          {error}{" "}
          <button type="button" className="btn btn-sm" onClick={() => setAttempt((n) => n + 1)}>Réessayer</button>
        </Callout>
      )}
      {!data && !error ? (
        <><Skeleton height={200} /><Skeleton height={420} /></>
      ) : !best ? (
        <Callout tone="critical">Aucune route ne respecte toutes les contraintes : élargissez la zone autorisée, le délai maximal ou le mode de qualité.</Callout>
      ) : (
        <>
          <section className="card route-hero s3">
            <div className="row-between">
              <span className="hero-label"><Router size={14} aria-hidden /> Route recommandée</span>
              <span className="row">
                <Badge tone="brand">{data.task_label}</Badge>
                <Badge>{best.zone === "Inconnue" ? "Zone non publiée" : best.zone}</Badge>
                <Badge>{data.n_feasible} chemins admissibles sur {data.n_paths}</Badge>
              </span>
            </div>
            <RouteLine p={best} origin={data.origin_label} />
            <div className="grid cols-3">
              <div className="tile">
                <span className="small muted">CO₂ par requête <InfoTip text="CO₂ = énergie consommée × intensité carbone du réseau électrique de la région." /></span>
                <b className="stat-value tabular">{smart(best.C)} g</b>
                <span className="small subtle">au lieu de {smart(data.ref_a.C)} g avec {data.ref_a.model} · <b className="good-text">−{pct(best.co2_saving_vs_a)}</b></span>
              </div>
              <div className="tile">
                <span className="small muted">Gain dû au choix de la région</span>
                <b className="stat-value tabular">{base && base.C > 0 ? `−${pct(1 - best.C / base.C)}` : "—"}</b>
                <span className="small subtle">par rapport au modèle seul de l'étape 1 ({base?.model}, {smart(base?.C ?? 0)} g)</span>
              </div>
              <div className="tile">
                <span className="small muted"><Timer size={13} aria-hidden style={{ verticalAlign: -2 }} /> Délai total (P95)</span>
                <b className="stat-value tabular">{num(best.latency_total, 1)} s</b>
                <span className="small subtle">dont réseau ≈ {best.rtt_ms != null ? `${num(best.rtt_ms)} ms` : "non estimé"}</span>
              </div>
            </div>
            {data.backup && (
              <div className="backup-line">
                <LifeBuoy size={16} aria-hidden />
                <span><b>Route de secours</b> (si {best.provider} est indisponible) : {data.backup.model} à {data.backup.choosable ? data.backup.city : `réseau ${data.backup.provider}`}
                  {" "}· {smart(data.backup.C)} g CO₂ · {data.backup.provider}. Comme en télécom, elle passe par un autre fournisseur pour ne pas tomber en même temps.</span>
              </div>
            )}
            {sameDiffers && data.same_model && (
              <div className="backup-line">
                <ArrowRight size={16} aria-hidden />
                <span>Si vous gardez <b>{data.same_model.model}</b> : la meilleure région est {data.same_model.choosable ? `${data.same_model.city} (${data.same_model.provider})` : `celle du fournisseur`}
                  {" "}· {smart(data.same_model.C)} g CO₂ par requête.</span>
              </div>
            )}
          </section>

          {data.notes.map((n) => <Callout key={n} tone="info">{n}</Callout>)}

          <Card title={<><Network size={17} aria-hidden /> Topologie du réseau</>}
            subtitle="De gauche à droite : votre ville, les régions cloud (couleur = intensité carbone de l'électricité), puis les modèles. Survolez un nœud pour isoler ses chemins.">
            <NetworkGraph data={data} />
          </Card>

          <Card title="Classement des chemins" subtitle="Coût du chemin = impact relatif (énergie, CO₂, eau) par rapport à la référence. Le premier est la route recommandée.">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>#</th><th>Modèle</th><th>Région</th><th>Électricité</th><th>Réseau</th><th>CO₂ / requête</th><th>Impact relatif</th><th>Zone</th></tr></thead>
                <tbody>
                  {data.paths.map((p, i) => (
                    <tr key={`${p.region_id}-${p.model}`} className={i === 0 ? "is-choice" : ""}>
                      <td className="tabular">{i + 1}</td>
                      <td><b>{p.model}</b></td>
                      <td>{p.choosable ? <>{p.city} <span className="subtle small">· {p.provider} {p.region}</span></> : <span className="subtle">Réseau {p.provider} (non choisie)</span>}</td>
                      <td className="tabular"><span className="swatch-inline" style={{ background: gridColor(p.grid_g_kwh) }} /> {num(p.grid_g_kwh)} g/kWh</td>
                      <td className="tabular">{p.rtt_ms != null ? `${num(p.rtt_ms)} ms` : "—"}</td>
                      <td className="tabular">{smart(p.C)} g</td>
                      <td className="tabular">{num(p.rel_impact * 100, 1)} %</td>
                      <td>{p.zone}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <details className="details">
            <summary>
              <span className="row" style={{ gap: 10 }}>
                <span className="icon-tile t-brand" style={{ width: 30, height: 30, borderRadius: 9 }}><ShieldCheck size={15} aria-hidden /></span>
                Comment ça marche ? Routage exact, et pourquoi pas d'apprentissage par renforcement
              </span>
              <ChevronDown size={18} className="chev" aria-hidden />
            </summary>
            <div className="details-body stack">
              <div className="grid cols-2">
                <div className="stack-sm">
                  <h3>Un routage comme OSPF</h3>
                  <p className="muted small">
                    Le réseau a deux sauts : <b>ville → région cloud → modèle</b>. Le délai réseau est estimé par la distance
                    (fibre à ~200 km/ms, détour ×1,6). Chaque chemin a un coût : l'impact relatif du modèle avec l'électricité de la région.
                    Les chemins qui ne respectent pas la qualité, le délai ou la zone sont coupés, puis EcoPilot prend le moins coûteux,
                    exactement comme l'algorithme de Dijkstra le ferait : le résultat est optimal, reproductible et explicable.
                  </p>
                </div>
                <div className="stack-sm">
                  <h3>Et le renforcement (RL) ?</h3>
                  <p className="muted small">
                    Le RL sert quand les coûts sont inconnus et qu'on reçoit une récompense réelle. Ici, les coûts sont connus et
                    EcoPilot n'appelle pas les modèles : un agent RL réapprendrait ce que le calcul exact donne déjà, en explorant parfois de
                    mauvais modèles. Une fois EcoPilot déployé en passerelle, un <b>bandit contextuel</b> (routage adaptatif) pourra ajuster
                    le choix avec les délais mesurés, les pannes et vos avis 👍/👎, déjà collectés, sans jamais sortir des chemins admissibles.
                  </p>
                </div>
              </div>
              <Callout tone="info">
                <span>Données : {info?.source ?? "Google Cloud, region-carbon-info (2024)"}. Les régions Azure et AWS reçoivent la valeur de la région Google
                  située sur le même réseau électrique. L'eau et le PUE restent les moyennes du fournisseur (non publiées par région).
                  Vérifiez chez le fournisseur que le modèle est bien proposé dans la région choisie.</span>
              </Callout>
            </div>
          </details>

          <NextStep step={4} cta="Projeter pour mon organisation"
            why={<>Bon modèle <b>et</b> bonne région, sur une année d'usage.</>} />
        </>
      )}
    </div>
  );
}

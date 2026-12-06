import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Car, Droplets, Factory, Home, MapPin, Printer, RotateCcw, Waves, Zap } from "lucide-react";
import { api, type Stats } from "../api";
import { useApp } from "../context";
import { C } from "../colors";
import { compact, energy, mass, num, pct, volume } from "../format";
import { PageBanner, STEPS, type StepN } from "../components/Journey";
import { Badge, Card, Metric } from "../components/ui";

function Section({ step, title, children, missing }: { step: StepN; title: string; children?: ReactNode; missing?: ReactNode }) {
  const s = STEPS[step - 1];
  return (
    <section className={`card s${step} ${missing ? "missing" : ""}`}>
      <div className="report-section">
        <div className="report-num">{step}</div>
        <div className="stack">
          <div>
            <div className="small subtle">{s.question}</div>
            <h2 style={{ fontSize: 19 }}>{title}</h2>
          </div>
          {missing ? (
            <div className="row-between">
              <span className="muted">{missing}</span>
              <Link to={s.to} className="btn btn-primary">{s.title} <ArrowRight size={15} aria-hidden /></Link>
            </div>
          ) : children}
        </div>
      </div>
    </section>
  );
}

export default function Report() {
  const { journey, setJourney, resetJourney, meta, taskLabel } = useApp();
  const navigate = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const { analysis: a, models: m, network: n, simulation: sim } = journey;
  const refName = meta?.reference_model ?? "GPT-5 (high)";

  useEffect(() => { setJourney({ reportSeen: true }); }, [setJourney]);
  useEffect(() => { api.stats().then(setStats).catch(() => undefined); }, []);

  // Répartition des requêtes annuelles par modèle (politique de routage).
  const shares = useMemo(() => {
    if (!sim) return [];
    const by = new Map<string, number>();
    for (const p of sim.result.policy) by.set(p.model, (by.get(p.model) ?? 0) + p.requests_year);
    const total = sim.result.requests_year || 1;
    const sorted = [...by.entries()].map(([model, n]) => ({ model, share: n / total })).sort((x, y) => y.share - x.share);
    const top = sorted.slice(0, 3);
    const rest = sorted.slice(3).reduce((s, x) => s + x.share, 0);
    return rest > 0 ? [...top, { model: `${sorted.length - 3} autres modèles`, share: rest }] : top;
  }, [sim]);
  const shareColors = [C.s1, C.s2, C.s3, C.muted];
  const top3 = shares.slice(0, 3).reduce((s, x) => s + (x.model.includes("autres") ? 0 : x.share), 0);
  const nModels = sim ? new Set(sim.result.policy.map((p) => p.model)).size : 0;
  const todo = STEPS.length - 1;
  const done = STEPS.slice(0, todo).filter((s) => s.done(journey)).length;

  const policyRows = useMemo(() => {
    if (!sim) return [];
    const byTask = new Map<string, { model: string; share: number }>();
    for (const p of sim.result.policy) {
      const cur = byTask.get(p.task);
      if (!cur || p.requests_year > cur.share) byTask.set(p.task, { model: p.model, share: p.requests_year });
    }
    return [...byTask.entries()];
  }, [sim]);

  return (
    <div className="page">
      <PageBanner step={5} title="Votre bilan EcoPilot"
        aside={<div className="row no-print">
          <button className="btn btn-white" onClick={() => window.print()}><Printer size={16} aria-hidden /> Imprimer / PDF</button>
          <button className="btn btn-glass" onClick={() => { resetJourney(); navigate("/assistant"); }}><RotateCcw size={16} aria-hidden /> Recommencer</button>
        </div>}>
        Quoi utiliser, combien on gagne, comment déployer.
        {done < todo && <> Il vous reste {todo - done} étape{todo - done > 1 ? "s" : ""} à compléter pour un bilan complet.</>}
      </PageBanner>

      <Section step={1} title="La recommandation pour votre requête"
        missing={!a && "Vous n'avez pas encore analysé de requête."}>
        {a && (
          <>
            <p className="verdict">
              Pour « <i>{a.prompt.length > 110 ? a.prompt.slice(0, 110) + "…" : a.prompt}</i> » ({a.task_label.toLowerCase()}, {a.lang_label.toLowerCase()}),
              utilisez <b>{a.model}</b> plutôt que {a.ref_model} : <b>{pct(a.quality)}</b> de sa qualité sur {a.benchmark_label},
              pour <b>{pct(a.savings.energy)} d'énergie en moins</b>.
            </p>
            <div className="grid cols-3">
              <Metric kind="energy" icon={<Zap size={18} />} label="Énergie économisée" value={`−${pct(a.savings.energy)}`} />
              <Metric kind="co2" icon={<Factory size={18} />} label="CO₂ évité" value={`−${pct(a.savings.co2)}`} />
              <Metric kind="water" icon={<Droplets size={18} />} label="Eau économisée" value={`−${pct(a.savings.water)}`} />
            </div>
          </>
        )}
      </Section>

      <Section step={2} title="Pourquoi ce choix est le bon"
        missing={!m && "Vous n'avez pas encore comparé les modèles."}>
        {m && (
          <p className="verdict">
            En {m.task_label.toLowerCase()}, <b>{m.feasible} modèles sur {m.n}</b> atteignent le niveau de qualité exigé dans le délai fixé.
            Parmi eux, <b>{m.choice ?? "aucun"}</b> est le plus sobre{m.energy_saving !== null && <> ({pct(m.energy_saving)} d'énergie en moins que {refName})</>}.
            Les modèles les plus puissants ne sont donc pas nécessaires : ils coûtent plus sans améliorer assez la réponse.
          </p>
        )}
      </Section>

      <Section step={3} title="Où exécuter vos requêtes"
        missing={!n && "Vous n'avez pas encore choisi de région cloud."}>
        {n && (
          <>
            <p className="verdict">
              Depuis <b>{n.origin_label}</b>, la route la plus sobre en {n.task_label.toLowerCase()} est <b>{n.model}</b>{" "}
              {n.choosable ? <>dans la région <b>{n.city}</b> ({n.provider} {n.region}), dont l'électricité émet {Math.round(n.grid_g_kwh)} gCO₂/kWh</> : <>sur le réseau {n.provider}</>}.
              {" "}Résultat : <b>{pct(n.co2_saving_vs_a)} de CO₂ en moins</b> que {refName}
              {n.co2_saving_vs_default > 0.005 && <>, dont <b>−{pct(n.co2_saving_vs_default)}</b> grâce au seul choix de la région</>}.
              {n.rtt_ms != null && <> Le réseau n'ajoute qu'environ {Math.round(n.rtt_ms)} ms.</>}
            </p>
            <div className="row">
              <Badge tone="brand"><MapPin size={12} aria-hidden /> {n.choosable ? `${n.city}, ${n.country}` : `Réseau ${n.provider}`}</Badge>
              <Badge>Zone : {n.zone_label}</Badge>
              {n.backup && <Badge>Secours : {n.backup}</Badge>}
            </div>
          </>
        )}
      </Section>

      <Section step={4} title="Ce que gagne votre organisation chaque année"
        missing={!sim && "Vous n'avez pas encore fait de projection pour votre organisation."}>
        {sim && (
          <>
            <p className="verdict">
              Avec <b>{compact(sim.params.volume_per_day)} requêtes par jour</b>, EcoPilot réduit l'énergie de <b>{pct(sim.result.gain.energy_mwh)}</b>
              {" "}({num(sim.result.saved.energy_mwh, 1)} MWh/an), le CO₂ de <b>{pct(sim.result.gain.co2_t)}</b> ({num(sim.result.saved.co2_t, 1)} t/an)
              et l'eau de <b>{pct(sim.result.gain.water_kl)}</b> ({num(sim.result.saved.water_kl)} kL/an).
            </p>
            <div className="grid cols-4">
              <Metric kind="energy" icon={<Home size={18} />} label="Foyers alimentés un an" value={num(sim.result.equivalences.households)} />
              <Metric kind="co2" icon={<Car size={18} />} label="Voitures retirées un an" value={num(sim.result.equivalences.cars)} />
              <Metric kind="water" icon={<Waves size={18} />} label="Piscines olympiques" value={num(sim.result.equivalences.pools, 2)} />
              <Metric kind="water" icon={<Droplets size={18} />} label="Personnes en eau potable" value={num(sim.result.equivalences.people_water)} />
            </div>
            {sim.result.network && sim.result.network.extra_saved.co2_t > 0 && (
              <p style={{ margin: 0 }}>
                Avec la bonne région : <b className="v-co2">−{pct(sim.result.network.gain.co2_t)}</b> de CO₂,
                {" "}<b className="v-co2">{num(sim.result.network.extra_saved.co2_t, 1)} t/an</b> évitées en plus.
              </p>
            )}
            <div className="stack-sm">
              <b>Répartition de vos requêtes entre les modèles</b>
              <div className="share-bar" role="img" aria-label="Répartition des requêtes par modèle">
                {shares.map((s, i) => <span key={s.model} style={{ width: `${s.share * 100}%`, background: shareColors[i] }} title={`${s.model} : ${pct(s.share)}`} />)}
              </div>
              <div className="legend" style={{ marginTop: 4 }}>
                {shares.map((s, i) => <span key={s.model}><i style={{ background: shareColors[i] }} />{s.model} · {pct(s.share)}</span>)}
              </div>
            </div>
          </>
        )}
      </Section>

      <Section step={5} title="Plan d'action recommandé">
        <ol className="actions-list">
          <li><div><b>Déployer la politique de routage.</b>{" "}
            {sim ? <>{policyRows.length} types de requêtes, {nModels} modèle{nModels > 1 ? "s" : ""} :
              les {Math.min(3, shares.filter((s) => !s.model.includes("autres")).length)} principaux couvrent {pct(top3)} des requêtes.</>
              : "Faites d'abord la projection (étape 3) pour obtenir la politique adaptée à vos usages."}</div></li>
          <li><div><b>Déployer dans la bonne région cloud.</b>{" "}
            {n ? <>{n.choosable ? <>Ouvrez le déploiement de {n.model} dans la région {n.city} ({n.provider} {n.region}) et vérifiez que le modèle y est proposé.</>
              : <>Préférez des modèles dont vous pouvez choisir la région (Azure OpenAI, AWS Bedrock, Google Vertex AI).</>}
              {n.backup && <> Gardez une route de secours chez un autre fournisseur : {n.backup}.</>}</>
              : "Faites l'étape 3 pour savoir dans quelle région exécuter vos requêtes."}</div></li>
          <li><div><b>Réserver les modèles les plus puissants aux cas qui l'exigent.</b> Le mode « Qualité maximale » reste disponible pour
            les tâches critiques ; partout ailleurs, le mode « Équilibré » garde au moins 90 % de la qualité.</div></li>
          <li><div><b>Fixer un budget environnemental annuel</b>{sim && <> : par exemple {num(sim.result.ecopilot.co2_t, 1)} t de CO₂ et {num(sim.result.ecopilot.water_kl)} kL d'eau</>},
            et le suivre dans l'<Link to="/historique">Historique</Link> pour éviter l'effet rebond (plus d'usage parce que c'est moins cher).</div></li>
          <li><div><b>Faire corriger les analyses par les utilisateurs</b> et réentraîner le classifieur depuis l'Historique, surtout pour l'arabe et la derja.
            {stats && stats.requests > 0 && <> Déjà {stats.requests} requête{stats.requests > 1 ? "s" : ""} analysée{stats.requests > 1 ? "s" : ""}, {energy(stats.saved.energy_wh)}, {mass(stats.saved.co2_g)} de CO₂ et {volume(stats.saved.water_ml)} d'eau évités.</>}</div></li>
          <li><div><b>Mettre à jour le catalogue chaque trimestre</b> : de nouveaux modèles plus sobres apparaissent régulièrement
            (données actuelles du {meta ? new Date(meta.snapshot).toLocaleDateString("fr-FR") : "…"}).</div></li>
        </ol>
        {policyRows.length > 0 && (
          <div className="table-wrap" style={{ maxHeight: "none" }}>
            <table className="table">
              <thead><tr><th>Type de requête</th><th>Modèle à utiliser (réponse la plus fréquente)</th></tr></thead>
              <tbody>{policyRows.map(([task, p]) => <tr key={task}><td><b>{taskLabel(task)}</b></td><td>{p.model}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Section>

      <Card className="no-print">
        <div className="row-between">
          <b>Méthode, formules et résultats mesurés</b>
          <Link to="/methode" className="btn btn-ghost">Voir la méthode <ArrowRight size={15} aria-hidden /></Link>
        </div>
      </Card>
    </div>
  );
}

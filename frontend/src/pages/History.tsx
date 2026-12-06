import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BrainCircuit, Droplets, Factory, History as HistoryIcon, RefreshCw, ThumbsDown, ThumbsUp, Trash2, Zap } from "lucide-react";
import { api, type HistoryItem, type Stats } from "../api";
import { useApp } from "../context";
import { date, energy, LANG_FLAGS, mass, pct, volume } from "../format";
import { C } from "../components/charts";
import { Badge, Callout, Card, Empty, Metric, PageHead, Spinner, Stat } from "../components/ui";

export default function HistoryPage() {
  const { toast, taskLabel, meta } = useApp();
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    Promise.all([api.history(200), api.stats()])
      .then(([h, s]) => { setItems(h); setStats(s); })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(refresh, [refresh]);

  const retrain = async () => {
    setBusy(true);
    try {
      const r = await api.retrain();
      toast(`Classifieur réentraîné : ${r.base_prompts} prompts de base + ${r.feedback_prompts} corrections`);
      refresh();
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    if (!window.confirm("Supprimer tout l'historique des requêtes ?")) return;
    await api.clearHistory();
    toast("Historique supprimé");
    refresh();
  };

  const byLang = stats ? Object.entries(stats.by_lang).map(([k, v]) => ({ k: meta?.languages.find((l) => l.key === k)?.label ?? k, v })) : [];
  const byTask = stats ? Object.entries(stats.by_task).map(([k, v]) => ({ k: taskLabel(k), v })).sort((a, b) => b.v - a.v) : [];
  const pending = stats ? stats.corrections - stats.feedback_in_model : 0;

  return (
    <div className="page">
      <PageHead
        eyebrow={<><HistoryIcon size={14} aria-hidden /> Historique</>}
        title="Votre impact, requête après requête"
        description="Chaque recommandation est enregistrée ; vos corrections réentraînent le classifieur."
        actions={<div className="row">
          <button className="btn btn-ghost" onClick={refresh}><RefreshCw size={15} aria-hidden />Actualiser</button>
          <button className="btn btn-danger" onClick={clear} disabled={!items?.length}><Trash2 size={15} aria-hidden />Vider</button>
        </div>}
      />
      {error && <Callout tone="critical">{error}</Callout>}

      {stats && (
        <div className="grid cols-4">
          <Card className="tight"><Metric kind="brand" icon={<HistoryIcon size={18} />} label="Requêtes analysées" value={stats.requests} /></Card>
          <Card className="tight"><Metric kind="energy" icon={<Zap size={18} />} label="Énergie évitée" value={energy(stats.saved.energy_wh)}
            sub={stats.energy_gain !== null ? <span className="delta-good strong">−{pct(stats.energy_gain)} vs réf. A</span> : undefined} /></Card>
          <Card className="tight"><Metric kind="co2" icon={<Factory size={18} />} label="CO₂ évité" value={mass(stats.saved.co2_g)} /></Card>
          <Card className="tight"><Metric kind="water" icon={<Droplets size={18} />} label="Eau économisée" value={volume(stats.saved.water_ml)} /></Card>
        </div>
      )}

      {stats && (
        <div className="grid cols-3">
          <Card title="Boucle d'apprentissage" subtitle="Corrections de tâche faites dans l'Assistant">
            <div className="stack">
              <div className="grid cols-2">
                <Stat label="Corrections" value={stats.corrections} size="sm" />
                <Stat label="Avis « utile »" value={stats.rated ? pct(stats.useful / stats.rated) : "—"} size="sm" />
              </div>
              <span className="small subtle">{stats.feedback_in_model} correction(s) déjà intégrée(s) au modèle · {Math.max(0, pending)} en attente</span>
              <button className="btn btn-primary" onClick={retrain} disabled={busy || stats.corrections === 0}>
                {busy ? <Spinner /> : <BrainCircuit size={16} aria-hidden />} Réentraîner le classifieur
              </button>
            </div>
          </Card>
          <Card title="Requêtes par langue">
            <ResponsiveContainer width="100%" height={170}>
              <BarChart data={byLang} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid stroke={C.grid} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis} />
                <YAxis type="category" dataKey="k" width={110} tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis} />
                <Tooltip cursor={{ fill: C.hover }} formatter={(v) => [v, "Requêtes"]} />
                <Bar dataKey="v" fill={C.s1} radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
          <Card title="Requêtes par tâche">
            <ResponsiveContainer width="100%" height={170}>
              <BarChart data={byTask} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid stroke={C.grid} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis} />
                <YAxis type="category" dataKey="k" width={150} tick={{ fill: C.ink2, fontSize: 12 }} stroke={C.axis} />
                <Tooltip cursor={{ fill: C.hover }} formatter={(v) => [v, "Requêtes"]} />
                <Bar dataKey="v" fill={C.s1} radius={[0, 4, 4, 0]} barSize={12} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </div>
      )}

      <Card title="Dernières requêtes">
        {items === null ? <Spinner /> : items.length === 0 ? (
          <Empty icon={<HistoryIcon size={28} />} title="Aucune requête enregistrée">Utilisez l'Assistant : chaque recommandation apparaîtra ici.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Date</th><th>Requête</th><th>Langue</th><th>Tâche</th><th>Modèle choisi</th><th className="num">Énergie évitée</th><th>Avis</th></tr>
              </thead>
              <tbody>
                {items.map((q) => {
                  const corrected = q.feedback_task && q.feedback_task !== q.predicted_task;
                  return (
                    <tr key={q.id}>
                      <td className="subtle tabular">{date(q.created_at)}</td>
                      <td className="truncate" title={q.prompt} dir="auto">{q.prompt}</td>
                      <td><span className="lang-tag">{LANG_FLAGS[q.lang]}</span></td>
                      <td>
                        {corrected
                          ? <span className="row" style={{ gap: 6 }}><s className="subtle">{taskLabel(q.predicted_task)}</s><Badge tone="warning">{taskLabel(q.feedback_task!)}</Badge></span>
                          : <span>{taskLabel(q.task)}{q.fallback && <> <Badge tone="warning">prudence</Badge></>}</span>}
                      </td>
                      <td>{q.model ?? "—"}</td>
                      <td className="num">{pct(q.energy_saved)}</td>
                      <td>{q.feedback_useful === true ? <ThumbsUp size={14} color={C.s3} aria-label="Utile" /> : q.feedback_useful === false ? <ThumbsDown size={14} color={C.s2} aria-label="Pas utile" /> : <span className="subtle">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

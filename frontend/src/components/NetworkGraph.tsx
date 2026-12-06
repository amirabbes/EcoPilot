import { useMemo, useState } from "react";
import type { NetworkPath, NetworkResult } from "../api";
import { num, smart } from "../format";

const W = 1000;
const ROW = 46;
const PAD = 30;
const X = { origin: 40, region: 380, model: 720 };
const NODE_W = { origin: 150, region: 230, model: 250 };
const NODE_H = 36;
const PER_MODEL = 3;

/** Couleur d'intensité carbone : une seule teinte (violet CO₂), claire = faible, foncée = forte (échelle log). */
export function gridColor(g: number): string {
  const t = Math.min(1, Math.max(0, Math.log10(Math.max(g, 1)) / Math.log10(700)));
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(226, 76)}, ${mix(219, 47)}, ${mix(250, 176)})`;
}

const key = (p: { model: string; region_id: string }) => `${p.region_id}→${p.model}`;

function curve(x1: number, y1: number, x2: number, y2: number) {
  const mx = (x1 + x2) / 2;
  return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
}

export default function NetworkGraph({ data }: { data: NetworkResult }) {
  const [focus, setFocus] = useState<string | null>(null);
  const { best, backup, same_model } = data;

  // Sous-graphe lisible : pour chaque modèle, ses 3 meilleures régions + celles des routes mises en avant.
  const { regions, models, edges } = useMemo(() => {
    const special = [best, backup, same_model].filter(Boolean) as NetworkPath[];
    const keep = new Set<string>(special.map((p) => p.region_id));
    for (const m of data.graph.models) {
      data.graph.edges.filter((e) => e.model === m).sort((a, b) => a.rel_impact - b.rel_impact)
        .slice(0, PER_MODEL).forEach((e) => keep.add(e.region_id));
    }
    const regions = data.graph.regions.filter((r) => keep.has(r.region_id))
      .sort((a, b) => Number(!a.choosable) - Number(!b.choosable) || a.grid_g_kwh - b.grid_g_kwh);
    const edges = data.graph.edges.filter((e) => keep.has(e.region_id));
    return { regions, models: data.graph.models, edges };
  }, [data, best, backup, same_model]);

  const height = Math.max(regions.length, models.length, 3) * ROW + PAD * 2;
  const yRegion = (i: number) => PAD + i * ROW + (height - PAD * 2 - regions.length * ROW) / 2 + ROW / 2;
  const yModel = (i: number) => PAD + i * ROW + (height - PAD * 2 - models.length * ROW) / 2 + ROW / 2;
  const yOrigin = height / 2;
  const rIndex = new Map(regions.map((r, i) => [r.region_id, i]));
  const mIndex = new Map(models.map((m, i) => [m, i]));
  const bestKey = best ? key(best) : null;
  const backupKey = backup ? key(backup) : null;
  const dim = (on: boolean) => (focus && !on ? 0.12 : 1);

  return (
    <div className="netgraph">
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`Réseau : ${data.origin_label} vers ${regions.length} régions cloud et ${models.length} modèles`}>
        {/* liens ville -> région */}
        {regions.map((r, i) => {
          const onBest = best?.region_id === r.region_id, onBackup = backup?.region_id === r.region_id;
          const on = focus === r.region_id || (!!focus && edges.some((e) => e.region_id === r.region_id && e.model === focus));
          return (
            <path key={`o-${r.region_id}`} d={curve(X.origin + NODE_W.origin, yOrigin, X.region, yRegion(i))}
              className={`ng-edge ${onBest ? "best" : onBackup ? "backup" : ""} ${r.choosable ? "" : "unknown"}`}
              style={{ opacity: dim(on || onBest) }}>
              <title>{r.rtt_ms != null ? `${data.origin_label} → ${r.city} : environ ${num(r.rtt_ms)} ms aller-retour` : "Emplacement non publié par le fournisseur"}</title>
            </path>
          );
        })}
        {/* liens région -> modèle */}
        {edges.map((e) => {
          const ri = rIndex.get(e.region_id), mi = mIndex.get(e.model);
          if (ri === undefined || mi === undefined) return null;
          const k = key(e);
          const cls = k === bestKey ? "best" : k === backupKey ? "backup" : "";
          const on = focus === e.model || focus === e.region_id;
          return (
            <path key={k} d={curve(X.region + NODE_W.region, yRegion(ri), X.model, yModel(mi))}
              className={`ng-edge ${cls}`} style={{ opacity: dim(on || cls === "best") }}>
              <title>{`${e.model} à ${regions[ri].city} : ${smart(e.C)} g CO₂ par requête, impact ${num(e.rel_impact * 100, 1)} % de la référence`}</title>
            </path>
          );
        })}
        {/* paquets qui circulent sur la route choisie */}
        {best && rIndex.has(best.region_id) && mIndex.has(best.model) && (
          <>
            <path d={curve(X.origin + NODE_W.origin, yOrigin, X.region, yRegion(rIndex.get(best.region_id)!))} className="ng-flow" />
            <path d={curve(X.region + NODE_W.region, yRegion(rIndex.get(best.region_id)!), X.model, yModel(mIndex.get(best.model)!))} className="ng-flow" />
          </>
        )}

        {/* nœud d'origine */}
        <g className="ng-node origin" transform={`translate(${X.origin},${yOrigin - NODE_H / 2})`}>
          <rect width={NODE_W.origin} height={NODE_H} rx={10} />
          <text x={14} y={23}>📍 {data.origin_label}</text>
        </g>

        {/* régions */}
        {regions.map((r, i) => {
          const on = best?.region_id === r.region_id;
          return (
            <g key={r.region_id} className={`ng-node region ${on ? "on" : ""} ${r.choosable ? "" : "unknown"}`}
              transform={`translate(${X.region},${yRegion(i) - NODE_H / 2})`}
              style={{ opacity: dim(focus === r.region_id || edges.some((e) => e.region_id === r.region_id && e.model === focus) || on) }}
              onMouseEnter={() => setFocus(r.region_id)} onMouseLeave={() => setFocus(null)} tabIndex={0}
              onFocus={() => setFocus(r.region_id)} onBlur={() => setFocus(null)}>
              <title>{r.choosable
                ? `${r.city} (${r.country}) · ${r.provider} ${r.region} · réseau électrique : ${num(r.grid_g_kwh)} gCO₂/kWh · ${r.zone}`
                : `${r.city} : région non choisie par le client, moyenne du fournisseur (${num(r.grid_g_kwh)} gCO₂/kWh)`}</title>
              <rect width={NODE_W.region} height={NODE_H} rx={10} />
              <rect x={8} y={9} width={18} height={18} rx={5} fill={gridColor(r.grid_g_kwh)} className="ng-swatch" />
              <text x={34} y={16} className="ng-title">{r.city}</text>
              <text x={34} y={29} className="ng-sub">{r.choosable ? `${r.provider} · ${r.region}` : "région non choisie"}</text>
              <text x={NODE_W.region - 10} y={23} textAnchor="end" className="ng-val">{num(r.grid_g_kwh)} g</text>
            </g>
          );
        })}

        {/* modèles */}
        {models.map((m, i) => {
          const on = best?.model === m;
          const host = data.graph.regions.find((r) => edges.some((e) => e.model === m && e.region_id === r.region_id))?.provider ?? "";
          return (
            <g key={m} className={`ng-node model ${on ? "on" : ""}`} transform={`translate(${X.model},${yModel(i) - NODE_H / 2})`}
              style={{ opacity: dim(focus === m || edges.some((e) => e.model === m && e.region_id === focus) || on) }}
              onMouseEnter={() => setFocus(m)} onMouseLeave={() => setFocus(null)} tabIndex={0}
              onFocus={() => setFocus(m)} onBlur={() => setFocus(null)}>
              <title>{m}</title>
              <rect width={NODE_W.model} height={NODE_H} rx={10} />
              <text x={12} y={16} className="ng-title">{m.length > 30 ? m.slice(0, 29) + "…" : m}</text>
              <text x={12} y={29} className="ng-sub">{on ? "★ route choisie" : host}</text>
            </g>
          );
        })}
      </svg>
      <div className="ng-legend">
        <span><i className="l-best" /> Route choisie (coût minimal)</span>
        <span><i className="l-backup" /> Route de secours (autre fournisseur)</span>
        <span><i className="l-other" /> Autres chemins possibles</span>
        <span className="ng-scale">Réseau électrique : <i style={{ background: gridColor(3) }} /> peu carboné
          <i style={{ background: gridColor(60) }} /> <i style={{ background: gridColor(300) }} /> <i style={{ background: gridColor(650) }} /> très carboné</span>
      </div>
    </div>
  );
}

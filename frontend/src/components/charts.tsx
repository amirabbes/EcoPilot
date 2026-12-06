import {
  CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from "recharts";
import type { ModelRow, RouteResult } from "../api";
import { num, pct, smart } from "../format";

import { C } from "../colors";

export { C };
const tick = () => ({ fill: C.ink2, fontSize: 12 });

// ------------------------------------------------------------------ formes de points (anneau de 2 px couleur de surface)
type ShapeProps = { cx?: number; cy?: number };
export const dot = (fill: string, r = 6) => (p: unknown) => {
  const { cx = 0, cy = 0 } = p as ShapeProps;
  return <circle cx={cx} cy={cy} r={r} fill={fill} stroke={C.ring} strokeWidth={2} />;
};
export const diamond = (fill: string, s = 8) => (p: unknown) => {
  const { cx = 0, cy = 0 } = p as ShapeProps;
  return <path d={`M${cx} ${cy - s}L${cx + s} ${cy}L${cx} ${cy + s}L${cx - s} ${cy}Z`} fill={fill} stroke={C.ring} strokeWidth={2} />;
};
export const star = (fill: string, R = 11) => (p: unknown) => {
  const { cx = 0, cy = 0 } = p as ShapeProps;
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? R * 0.45 : R;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  }).join(" ");
  return <polygon points={pts} fill={fill} stroke={C.ring} strokeWidth={2} strokeLinejoin="round" />;
};

function logTicks(values: number[]): number[] {
  const v = values.filter((x) => x > 0);
  if (!v.length) return [];
  const lo = Math.min(...v), hi = Math.max(...v);
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
    for (const m of [1, 2, 5]) {
      const t = m * 10 ** e;
      if (t >= lo / 1.5 && t <= hi * 1.5) out.push(t);
    }
  }
  return out;
}

/** Domaine logarithmique avec marge, pour que les points extrêmes ne soient pas coupés. */
function logDomain(values: number[], pad = 1.6): [number, number] {
  const v = values.filter((x) => x > 0);
  if (!v.length) return [0.01, 1];
  return [Math.min(...v) / pad, Math.max(...v) * pad];
}

const tickFmt = (v: number) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: v < 0.1 ? 2 : v < 1 ? 1 : 0 }).format(v);

function ModelTip({ active, payload, bench }: { active?: boolean; payload?: { payload: ModelRow }[]; bench: string }) {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="chart-tip">
      <strong>{m.model}</strong>
      <div className="kv"><span>Hébergeur</span><b>{m.host ?? "—"}</b></div>
      <div className="kv"><span>Score {bench}</span><b>{num(m.score)}</b></div>
      {m.rel_impact !== null && <div className="kv"><span>Impact relatif</span><b>{pct(m.rel_impact, 1)}</b></div>}
      <div className="kv"><span>Énergie</span><b>{smart(m.energy_wh)} Wh</b></div>
      <div className="kv"><span>CO₂ · eau</span><b>{smart(m.co2_g)} g · {smart(m.water_ml)} mL</b></div>
      <div className="kv"><span>Latence P95</span><b>{num(m.latency_p95)} s</b></div>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; kind?: "dot" | "diamond" | "line" | "star" }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label}>
          {i.kind === "star"
            ? <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden><polygon points="12,2 15,9 22,9 16.5,14 18.5,22 12,17.5 5.5,22 7.5,14 2,9 9,9" fill={i.color} /></svg>
            : <i className={i.kind === "diamond" ? "diamond" : i.kind === "line" ? "line" : ""} style={{ background: i.color }} />}
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Qualité (score du benchmark) contre impact relatif, avec frontière de Pareto. */
export function ParetoChart({ result, height = 340, refModel }: { result: RouteResult; height?: number; refModel: string }) {
  const cands = result.candidates.filter((c) => c.rel_impact !== null && c.score !== null);
  const front = cands.filter((c) => c.pareto).sort((a, b) => (a.rel_impact ?? 0) - (b.rel_impact ?? 0));
  const others = cands.filter((c) => !c.pareto && !c.selected);
  const ref = cands.filter((c) => c.model === refModel);
  const choice = cands.filter((c) => c.selected);
  const xs = cands.map((c) => c.rel_impact as number);
  const xDomain = logDomain(xs, 1.4);
  const ticks = logTicks(xs).filter((t) => t >= xDomain[0] && t <= xDomain[1]);
  return (
    <div>
      <Legend items={[
        { label: "Autres modèles", color: C.muted },
        { label: "Frontière de Pareto", color: C.s1, kind: "line" },
        { label: `Référence A (${refModel})`, color: C.s3, kind: "diamond" },
        { label: "Choix EcoPilot", color: C.s2, kind: "star" },
      ]} />
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart margin={{ top: 10, right: 16, bottom: 28, left: 4 }}>
          <CartesianGrid stroke={C.grid} />
          <XAxis
            type="number" dataKey="rel_impact" scale="log" domain={xDomain} ticks={ticks} allowDataOverflow
            tickFormatter={(v: number) => pct(v, v < 0.01 ? 1 : 0)} tick={tick()} stroke={C.axis}
            label={{ value: `Impact relatif (fraction de ${refModel}) — plus à gauche = plus sobre`, position: "insideBottom", offset: -16, fill: C.ink2, fontSize: 12 }}
          />
          <YAxis
            type="number" dataKey="score" domain={[0, (max: number) => Math.min(100, Math.ceil((max + 5) / 10) * 10)]} tick={tick()} stroke={C.axis} width={44}
            label={{ value: `Score ${result.benchmark_label}`, angle: -90, position: "insideLeft", offset: 10, fill: C.ink2, fontSize: 12, style: { textAnchor: "middle" } }}
          />
          <ReferenceLine y={result.threshold} stroke={C.ink2} strokeDasharray="4 4"
            label={{ value: `Seuil de qualité ${num(result.threshold)}`, position: "insideTopLeft", fill: C.ink2, fontSize: 11.5 }} />
          <Tooltip content={<ModelTip bench={result.benchmark_label} />} cursor={{ strokeDasharray: "3 3", stroke: C.axis }} />
          <Scatter data={others} shape={dot(C.muted)} isAnimationActive={false} />
          <Scatter data={front} shape={dot(C.s1)} line={{ stroke: C.s1, strokeWidth: 2 }} lineType="joint" isAnimationActive={false} />
          <Scatter data={ref} shape={diamond(C.s3)} isAnimationActive={false} />
          <Scatter data={choice} shape={star(C.s2)} isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Plan CO₂ – eau par requête (échelles logarithmiques). */
export function CarbonWaterChart({ result, height = 340, refModel }: { result: RouteResult; height?: number; refModel: string }) {
  const c = result.candidates;
  const others = c.filter((m) => !m.selected && m.model !== refModel);
  const ref = [result.ref_a];
  const choice = result.choice ? [result.choice] : [];
  const all = [...c, result.ref_a];
  const xD = logDomain(all.map((m) => m.co2_g));
  const yD = logDomain(all.map((m) => m.water_ml));
  const xT = logTicks(all.map((m) => m.co2_g)).filter((t) => t >= xD[0] && t <= xD[1]);
  const yT = logTicks(all.map((m) => m.water_ml)).filter((t) => t >= yD[0] && t <= yD[1]);
  return (
    <div>
      <Legend items={[
        { label: "Modèles candidats", color: C.muted },
        { label: `Référence A (${refModel})`, color: C.s3, kind: "diamond" },
        { label: "Choix EcoPilot", color: C.s2, kind: "star" },
      ]} />
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart margin={{ top: 10, right: 16, bottom: 28, left: 4 }}>
          <CartesianGrid stroke={C.grid} />
          <XAxis type="number" dataKey="co2_g" scale="log" domain={xD} ticks={xT}
            tickFormatter={tickFmt} tick={tick()} stroke={C.axis} allowDataOverflow
            label={{ value: "CO₂ par requête (g, échelle log)", position: "insideBottom", offset: -16, fill: C.ink2, fontSize: 12 }} />
          <YAxis type="number" dataKey="water_ml" scale="log" domain={yD} ticks={yT}
            tickFormatter={tickFmt} tick={tick()} stroke={C.axis} width={44} allowDataOverflow
            label={{ value: "Eau par requête (mL)", angle: -90, position: "insideLeft", offset: 10, fill: C.ink2, fontSize: 12, style: { textAnchor: "middle" } }} />
          <Tooltip content={<ModelTip bench={result.benchmark_label} />} cursor={{ strokeDasharray: "3 3", stroke: C.axis }} />
          <Scatter data={others} shape={dot(C.muted)} isAnimationActive={false} />
          <Scatter data={ref} shape={diamond(C.s3)} isAnimationActive={false} />
          <Scatter data={choice} shape={star(C.s2)} isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

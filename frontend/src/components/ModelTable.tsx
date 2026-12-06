import { useMemo, useState } from "react";
import { ArrowDownUp, Star } from "lucide-react";
import type { ModelRow } from "../api";
import { num, pct, smart } from "../format";
import { Badge } from "./ui";

type Key = "status" | "model" | "score" | "rel_impact" | "energy_wh" | "co2_g" | "water_ml" | "latency_p95";

/** Ordre de statut : choix, admissible, trop lent, qualité insuffisante. */
const rank = (m: ModelRow) => (m.selected ? 0 : m.feasible ? 1 : m.quality_ok ? 2 : 3);

function status(m: ModelRow) {
  if (m.selected) return <Badge tone="brand"><Star size={11} aria-hidden /> Choix</Badge>;
  if (m.feasible) return <Badge tone="good">Admissible</Badge>;
  if (m.quality_ok) return <Badge tone="warning">Trop lent</Badge>;
  return <Badge>Qualité insuffisante</Badge>;
}

export default function ModelTable({ rows, benchLabel, compact = false, maxImpact }: {
  rows: ModelRow[]; benchLabel: string; compact?: boolean; maxImpact?: number;
}) {
  const [sort, setSort] = useState<{ key: Key; asc: boolean }>({ key: "status", asc: true });
  const sorted = useMemo(() => {
    const s = [...rows].sort((a, b) => {
      if (sort.key === "status") {
        const d = rank(a) - rank(b) || (a.rel_impact ?? 0) - (b.rel_impact ?? 0);
        return sort.asc ? d : -d;
      }
      const va = a[sort.key], vb = b[sort.key];
      if (va === null) return 1;
      if (vb === null) return -1;
      const d = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
      return sort.asc ? d : -d;
    });
    return s;
  }, [rows, sort]);
  const top = maxImpact ?? Math.max(...rows.map((r) => r.rel_impact ?? 0), 1);

  const Th = ({ k, children, numeric = true }: { k: Key; children: string; numeric?: boolean }) => (
    <th className={`sortable ${numeric ? "num" : ""}`} onClick={() => setSort((s) => ({ key: k, asc: s.key === k ? !s.asc : k !== "score" }))}
      aria-sort={sort.key === k ? (sort.asc ? "ascending" : "descending") : "none"}>
      {children} {sort.key === k && <ArrowDownUp size={11} aria-hidden />}
    </th>
  );

  return (
    <div className="table-wrap" style={compact ? { maxHeight: 340 } : undefined}>
      <table className="table">
        <thead>
          <tr>
            {!compact && <Th k="status" numeric={false}>Statut</Th>}
            <Th k="model" numeric={false}>Modèle</Th>
            {!compact && <th>Hébergeur</th>}
            <Th k="score">{benchLabel}</Th>
            <Th k="rel_impact">Impact relatif</Th>
            <Th k="energy_wh">Wh</Th>
            {!compact && <Th k="co2_g">g CO₂</Th>}
            {!compact && <Th k="water_ml">mL eau</Th>}
            <Th k="latency_p95">P95 (s)</Th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((m) => (
            <tr key={m.model} className={m.selected ? "is-choice" : undefined}>
              {!compact && <td>{status(m)}</td>}
              <td className="truncate" title={m.model}><b style={{ fontWeight: m.selected ? 700 : 550 }}>{m.model}</b></td>
              {!compact && <td className="muted">{m.host}</td>}
              <td className="num">{num(m.score)}</td>
              <td className="num">
                {compact ? pct(m.rel_impact, 1) : (
                  <div className="bar-cell">
                    <div className="bar"><span style={{ width: `${Math.min(1, (m.rel_impact ?? 0) / top) * 100}%` }} /></div>
                    <span className="tabular" style={{ minWidth: 44, textAlign: "right" }}>{pct(m.rel_impact, 1)}</span>
                  </div>
                )}
              </td>
              <td className="num">{smart(m.energy_wh)}</td>
              {!compact && <td className="num">{smart(m.co2_g)}</td>}
              {!compact && <td className="num">{smart(m.water_ml)}</td>}
              <td className="num">{num(m.latency_p95)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

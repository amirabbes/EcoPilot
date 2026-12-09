// Client typé de l'API EcoPilot (FastAPI).

export type TaskKey = "code" | "math" | "science" | "instructions" | "long_context" | "agentic" | "vision" | "general";
export type LengthKey = "Short" | "Medium" | "Long";
export type LangKey = "en" | "fr" | "ar" | "derja";
export type ModeKey = "Éco" | "Équilibré" | "Performance";
export type PriorityKey = "Équilibrée" | "Énergie" | "CO₂" | "Eau";

export type OriginKey = "tunis" | "sfax" | "sousse" | "alger" | "casablanca" | "paris";
export type ZoneKey = "all" | "europe" | "ue";

export interface Preferences {
  mode: ModeKey;
  priority: PriorityKey;
  latency_budget_s: number;
  concise: boolean;
  origin: OriginKey;   // ville d'où partent les requêtes (routage réseau)
  zone: ZoneKey;       // zone de résidence des données autorisée
}

export interface ModelRow {
  model: string;
  company: string | null;
  host: string | null;
  score: number | null;
  rel_impact: number | null;
  energy_wh: number;
  co2_g: number;
  water_ml: number;
  energy_std: number | null;
  latency_p95: number;
  latency_median: number;
  pareto: boolean;
  feasible: boolean;
  quality_ok: boolean;
  latency_ok: boolean;
  selected: boolean;
}

export interface Savings {
  energy: number;
  co2: number;
  water: number;
  speedup: number;
}

export interface RouteResult {
  task: TaskKey;
  task_label: string;
  length: LengthKey;
  lang: LangKey;
  mode: ModeKey;
  benchmark: string;
  benchmark_label: string;
  quality_fraction: number;
  threshold: number;
  best_score: number;
  fallback: boolean;
  concise: boolean;
  choice: ModelRow | null;
  ref_a: ModelRow;
  ref_b: ModelRow;
  savings_vs_a: Savings | null;
  savings_vs_b: Savings | null;
  quality_retained_vs_a: number | null;
  explanation: string;
  notes: string[];
  candidates: ModelRow[];
}

export interface Analysis {
  lang: LangKey;
  lang_label: string;
  task: TaskKey;
  task_label: string;
  confidence: number;
  length: LengthKey;
  rule: string | null;
  probas: { task: TaskKey; label: string; p: number }[];
  text_task?: TaskKey | null;
  text_task_label?: string | null;
  text_confidence?: number | null;
  required_tasks?: TaskKey[];
}

export interface RouteResponse {
  request_id: number;
  analysis: Analysis;
  result: RouteResult;
}

export interface Meta {
  tasks: { key: TaskKey; label: string; benchmark: string; benchmark_label: string; default_length: LengthKey }[];
  modes: { key: ModeKey; fraction: number }[];
  priorities: PriorityKey[];
  languages: { key: LangKey; label: string }[];
  lengths: { key: LengthKey; output_tokens: number }[];
  default_length_mix: Record<LengthKey, number>;
  reference_model: string;
  confidence_threshold: number;
  snapshot: string;
  n_models: number;
  defaults: { mode: ModeKey; latency_budget_s: number };
}

export interface HistoryItem {
  id: number;
  created_at: string;
  prompt: string;
  lang: LangKey;
  predicted_task: TaskKey;
  confidence: number;
  task: TaskKey;
  length: LengthKey;
  mode: ModeKey;
  priority: PriorityKey;
  model: string | null;
  host: string | null;
  score: number | null;
  energy_wh: number | null;
  co2_g: number | null;
  water_ml: number | null;
  energy_saved: number | null;
  fallback: boolean;
  feedback_task: TaskKey | null;
  feedback_useful: boolean | null;
}

export interface VisionFamily {
  key: "openai" | "google" | "anthropic" | "open";
  label: string; method: string; unit: string;
  resized: [number, number]; grid: [number, number]; tokens: number; tokens_light: number; tile_px: number;
}

export interface ImageInfo {
  width: number; height: number; format: string; size_kb: number; megapixels: number;
  kind: "photo" | "document" | "graphic"; kind_label: string; light_size: [number, number];
  families: VisionFamily[];
}

/** Même règle que core/vision.family_of. */
export function familyOf(model: string | null | undefined): VisionFamily["key"] {
  const m = (model ?? "").toLowerCase();
  if (m.includes("gpt") || /^o[134]/.test(m)) return "openai";
  if (m.includes("claude")) return "anthropic";
  if (m.includes("gemini") || m.includes("gemma")) return "google";
  return "open";
}

export interface Stats {
  requests: number;
  saved: { energy_wh: number; co2_g: number; water_ml: number };
  energy_gain: number | null;
  by_task: Record<string, number>;
  by_lang: Record<string, number>;
  by_model: Record<string, number>;
  corrections: number;
  misclassified: number;
  useful: number;
  rated: number;
  feedback_in_model: number;
}

export interface Impact {
  energy_mwh: number;
  co2_t: number;
  water_kl: number;
}

export interface SimulationParams extends Preferences {
  volume_per_day: number;
  lang: LangKey;
  task_mix: Partial<Record<TaskKey, number>>;
  length_mix: Record<LengthKey, number>;
}

export interface SimulationResult {
  baseline: Impact;
  ecopilot: Impact;
  saved: Impact;
  gain: Impact;
  equivalences: { households: number; cars: number; pools: number; people_water: number };
  policy: { task: TaskKey; length: LengthKey; model: string; host: string; requests_year: number; net_model: string; net_region: string }[];
  requests_year: number;
  network: Impact & { origin: OriginKey; origin_label: string; zone: ZoneKey; gain: Impact; extra_saved: Impact; extra_cars: number };
}

export interface NetworkPath {
  model: string; host: string; provider: string; region_id: string; region: string; city: string; country: string;
  zone: "UE" | "Europe" | "Hors Europe" | "Inconnue"; grid_g_kwh: number; rtt_ms: number | null;
  E: number; C: number; W: number; rel_impact: number; latency_total: number; latency_model: number; score: number;
  choosable: boolean; grid_note: string; co2_saving_vs_a: number; co2_saving_vs_default: number;
}

export interface NetworkResult {
  task: TaskKey; task_label: string; length: LengthKey; benchmark: string;
  origin: OriginKey; origin_label: string; zone: ZoneKey; zone_label: string;
  ref_a: { model: string; C: number; E: number; W: number };
  base_choice: { model: string; host: string; C: number; E: number; W: number; rel_impact: number; grid_g_kwh: number } | null;
  best: NetworkPath | null; backup: NetworkPath | null; same_model: NetworkPath | null;
  n_paths: number; n_feasible: number;
  graph: {
    regions: { region_id: string; region: string; provider: string; city: string; country: string; zone: string; grid_g_kwh: number; rtt_ms: number | null; choosable: boolean }[];
    models: string[];
    edges: { model: string; region_id: string; C: number; rel_impact: number; latency_total: number }[];
  };
  paths: NetworkPath[];
  notes: string[];
}

export interface RegionsInfo {
  origins: { key: OriginKey; label: string }[];
  zones: { key: ZoneKey; label: string }[];
  regions: { id: string; provider: string; region: string; city: string; country: string; zone: string; grid_g_kwh: number; google_cfe: number; grid_note: string }[];
  source: string;
}

export interface Scenario {
  id: number;
  name: string;
  created_at: string;
  params: SimulationParams;
  result: SimulationResult;
}

export type Row = Record<string, string | number | boolean | null>;

export interface Results {
  gains: Row[] | null;
  ablation: Row[] | null;
  classifiers: Row[] | null;
  end_to_end: Row[] | null;
  threshold_sweep: Row[] | null;
  formula_check: Record<string, number>;
  coverage: Record<string, number>;
  default_mode: string;
}

/** Erreurs passagères de l'hébergeur (serveur gratuit qui se réveille ou surchargé) : on réessaie. */
const TRANSIENT = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [1000, 2000, 3000, 5000, 8000, 10000];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function request<T>(path: string, init?: RequestInit, retry = (init?.method ?? "GET") === "GET"): Promise<T> {
  let res: Response | null = null;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(`/api${path}`, { headers: { "Content-Type": "application/json" }, ...init });
      if (!retry || !TRANSIENT.has(res.status) || attempt >= RETRY_DELAYS_MS.length) break;
    } catch (e) {
      // Réseau coupé ou serveur injoignable pendant son réveil.
      if (!retry || attempt >= RETRY_DELAYS_MS.length) {
        throw new Error("Serveur injoignable : vérifiez la connexion puis rechargez la page.", { cause: e });
      }
    }
    await wait(RETRY_DELAYS_MS[attempt]);
  }
  if (TRANSIENT.has(res.status)) {
    throw new Error("Le serveur met du temps à répondre (il se réveillait peut-être). Rechargez la page dans quelques secondes.");
  }
  if (!res.ok) {
    let detail = `Erreur ${res.status}`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
      else if (Array.isArray(body.detail)) detail = body.detail.map((d: { msg: string }) => d.msg).join(" · ");
    } catch {
      /* réponse non JSON */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

const post = <T,>(path: string, body: unknown) => request<T>(path, { method: "POST", body: JSON.stringify(body) });
/** POST de calcul pur (sans effet de bord) : on peut le réessayer sans risque. */
const compute = <T,>(path: string, body: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body) }, true);

export const api = {
  meta: () => request<Meta>("/meta"),
  route: (body: Preferences & {
    prompt: string; has_image: boolean; task?: TaskKey | null; length?: LengthKey | null; lang?: LangKey | null;
    request_id?: number | null;
  }) => compute<RouteResponse>("/route", body),
  network: (body: Preferences & { task: TaskKey; length?: LengthKey | null; lang: LangKey; confidence?: number; task_probas?: Partial<Record<TaskKey, number>> | null; max_models?: number; required_tasks?: TaskKey[] }) =>
    compute<NetworkResult>("/network", body),
  regions: () => request<RegionsInfo>("/regions"),
  image: (data: string) => compute<ImageInfo>("/image", { data }),
  models: (body: Preferences & { task: TaskKey; length?: LengthKey | null; lang: LangKey }) =>
    compute<RouteResult>("/models", body),
  feedback: (id: number, body: { useful?: boolean; correct_task?: TaskKey }) =>
    post<HistoryItem>(`/requests/${id}/feedback`, body),
  history: (limit = 100) => request<HistoryItem[]>(`/history?limit=${limit}`),
  clearHistory: () => request<{ deleted: boolean }>("/history", { method: "DELETE" }),
  stats: () => request<Stats>("/stats"),
  retrain: () => post<{ base_prompts: number; feedback_prompts: number }>("/retrain", {}),
  simulate: (body: SimulationParams) => compute<SimulationResult>("/simulate", body),
  scenarios: () => request<Scenario[]>("/scenarios"),
  saveScenario: (name: string, params: SimulationParams) => post<Scenario>("/scenarios", { name, params }),
  deleteScenario: (id: number) => request<{ deleted: number }>(`/scenarios/${id}`, { method: "DELETE" }),
  results: () => request<Results>("/results"),
};

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type LangKey, type LengthKey, type Meta, type Preferences, type SimulationParams, type SimulationResult, type TaskKey } from "./api";
import { applyChartColors } from "./colors";

export type ThemeMode = "light" | "dark";
export type Accent = "emerald" | "ocean" | "violet" | "coral";
export const ACCENTS: { key: Accent; label: string; swatch: string }[] = [
  { key: "emerald", label: "Émeraude", swatch: "#0f7a55" },
  { key: "ocean", label: "Océan", swatch: "#1b64be" },
  { key: "violet", label: "Violet", swatch: "#6a4ce2" },
  { key: "coral", label: "Corail", swatch: "#c2410c" },
];

/** Ce que l'utilisateur a fait à chaque étape du parcours (conservé entre les visites). */
export interface Journey {
  analysis?: {
    prompt: string; task: TaskKey; task_label: string; lang: LangKey; lang_label: string; length: LengthKey;
    model: string; host: string | null; benchmark_label: string; quality: number | null; ref_model: string;
    savings: { energy: number; co2: number; water: number }; latency_p95: number;
  };
  models?: { task: TaskKey; task_label: string; length: LengthKey; n: number; feasible: number; choice: string | null; energy_saving: number | null };
  network?: {
    task: TaskKey; task_label: string; origin_label: string; zone_label: string;
    model: string; provider: string; region: string; city: string; country: string; choosable: boolean;
    grid_g_kwh: number; rtt_ms: number | null; co2_saving_vs_a: number; co2_saving_vs_default: number;
    base_model: string | null; backup: string | null;
  };
  simulation?: { params: SimulationParams; result: SimulationResult };
  reportSeen?: boolean;
}

interface AppState {
  journey: Journey;
  setJourney: (patch: Partial<Journey>) => void;
  resetJourney: () => void;
  meta: Meta | null;
  metaError: string | null;
  prefs: Preferences;
  setPrefs: (p: Partial<Preferences>) => void;
  toast: (msg: string) => void;
  taskLabel: (key: string) => string;
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
  helpOpen: boolean;
  setHelpOpen: (v: boolean) => void;
}

const DEFAULT_PREFS: Preferences = { mode: "Équilibré", priority: "Équilibrée", latency_budget_s: 90, concise: false, origin: "tunis", zone: "all" };
const Ctx = createContext<AppState | null>(null);

function stored<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [prefs, setPrefsState] = useState<Preferences>(() => ({ ...DEFAULT_PREFS, ...stored("ecopilot.prefs", {}) }));
  const [mode, setModeState] = useState<ThemeMode>(() =>
    stored<ThemeMode | null>("ecopilot.mode", null) ??
    (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  const [accent, setAccentState] = useState<Accent>(() => stored<Accent>("ecopilot.accent", "emerald"));
  applyChartColors(mode);
  const [journey, setJourneyState] = useState<Journey>(() => stored<Journey>("ecopilot.journey", {}));
  const setJourney = useCallback((patch: Partial<Journey>) => {
    setJourneyState((prev) => {
      const next = { ...prev, ...patch };
      localStorage.setItem("ecopilot.journey", JSON.stringify(next));
      return next;
    });
  }, []);
  const resetJourney = useCallback(() => { localStorage.removeItem("ecopilot.journey"); setJourneyState({}); }, []);

  useEffect(() => {
    api.meta().then(setMeta).catch((e: Error) => setMetaError(e.message));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    document.documentElement.dataset.accent = accent;
    // Impression (bouton ou Ctrl+P) toujours en thème clair.
    const before = () => { document.documentElement.dataset.theme = "light"; };
    const after = () => { document.documentElement.dataset.theme = mode; };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, [mode, accent]);

  const setPrefs = useCallback((p: Partial<Preferences>) => {
    setPrefsState((prev) => {
      const next = { ...prev, ...p };
      localStorage.setItem("ecopilot.prefs", JSON.stringify(next));
      return next;
    });
  }, []);
  const setMode = useCallback((m: ThemeMode) => { localStorage.setItem("ecopilot.mode", JSON.stringify(m)); setModeState(m); }, []);
  const setAccent = useCallback((a: Accent) => { localStorage.setItem("ecopilot.accent", JSON.stringify(a)); setAccentState(a); }, []);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const taskLabel = useCallback(
    (key: string) => meta?.tasks.find((t) => t.key === key)?.label ?? key,
    [meta],
  );

  return (
    <Ctx.Provider value={{ journey, setJourney, resetJourney, meta, metaError, prefs, setPrefs, toast, taskLabel, mode, setMode, accent, setAccent, helpOpen, setHelpOpen }}>
      {children}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </Ctx.Provider>
  );
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp doit être utilisé dans AppProvider");
  return v;
}

/** Valeur retardée (évite un appel API à chaque mouvement de curseur). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

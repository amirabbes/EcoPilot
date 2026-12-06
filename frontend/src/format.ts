const nf = (digits: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function pct(x: number | null | undefined, digits = 0): string {
  if (x === null || x === undefined || Number.isNaN(x)) return "—";
  // Près de 100 % sans l'atteindre : une décimale, pour ne pas afficher « 100 % » à tort.
  if (digits === 0 && Math.abs(x) >= 0.995 && Math.abs(x) < 1) {
    const d = Math.abs(x) >= 0.9995 ? 2 : 1;
    return `${nf(d).format(Math.trunc(x * 10 ** (d + 2)) / 10 ** d)} %`;
  }
  return `${nf(digits).format(x * 100)} %`;
}

export function num(x: number | null | undefined, digits = 0): string {
  if (x === null || x === undefined || Number.isNaN(x)) return "—";
  return nf(digits).format(x);
}

/** Nombre compact avec unité adaptée (1,2 k / 3,4 M). */
export function compact(x: number | null | undefined): string {
  if (x === null || x === undefined || Number.isNaN(x)) return "—";
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(x);
}

/** Précision adaptée à l'ordre de grandeur. */
export function smart(x: number | null | undefined): string {
  if (x === null || x === undefined || Number.isNaN(x)) return "—";
  const a = Math.abs(x);
  if (a >= 100) return num(x, 0);
  if (a >= 10) return num(x, 1);
  if (a >= 1) return num(x, 2);
  return num(x, 3);
}

/** Énergie en Wh -> unité lisible. */
export function energy(wh: number): string {
  if (wh >= 1e6) return `${smart(wh / 1e6)} MWh`;
  if (wh >= 1e3) return `${smart(wh / 1e3)} kWh`;
  return `${smart(wh)} Wh`;
}

export function mass(g: number): string {
  if (g >= 1e6) return `${smart(g / 1e6)} t`;
  if (g >= 1e3) return `${smart(g / 1e3)} kg`;
  return `${smart(g)} g`;
}

export function volume(ml: number): string {
  if (ml >= 1e6) return `${smart(ml / 1e6)} m³`;
  if (ml >= 1e3) return `${smart(ml / 1e3)} L`;
  return `${smart(ml)} mL`;
}

export function date(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
}

export const LENGTH_LABELS: Record<string, string> = {
  Short: "Courte",
  Medium: "Moyenne",
  Long: "Longue",
};

export const LANG_FLAGS: Record<string, string> = { en: "EN", fr: "FR", ar: "AR", derja: "TN" };

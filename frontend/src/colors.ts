// Couleurs des graphiques : palette catégorielle validée (créneaux 1-3), pas de pas dédiés au mode sombre.
const LIGHT = {
  s1: "#257de0", s2: "#f47230", s3: "#00b894", muted: "#bdbfbc",
  grid: "#e7e7e7", axis: "#c2c2c2", ink: "#191919", ink2: "#5e625f", ring: "#ffffff", hover: "rgba(0,0,0,0.04)",
};
const DARK = {
  s1: "#338ced", s2: "#e76624", s3: "#00a888", muted: "#5b5e5c",
  grid: "#303030", axis: "#474747", ink: "#efefef", ink2: "#9c9c9c", ring: "#1c1e1d", hover: "rgba(255,255,255,0.05)",
};

/** Objet partagé, mis à jour par le fournisseur de thème avant chaque rendu. */
export const C = { ...LIGHT };

export function applyChartColors(mode: "light" | "dark") {
  Object.assign(C, mode === "dark" ? DARK : LIGHT);
}

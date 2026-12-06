import { useEffect } from "react";

const REVEAL = ".card, .banner, .next-step, .route-hero, .net-teaser, .path > li, .tile, .sample, .recap, .details";
const TILT = ".tilt, .path-card, .kpi, .sample, .hero-num";

/**
 * Effets globaux, sans dépendance :
 * - apparition douce des blocs qui entrent dans l'écran pendant le défilement ;
 * - relief 3D (inclinaison) des cartes marquées .tilt sous la souris.
 * Désactivés si l'utilisateur demande moins d'animations. Le contenu reste visible si le JS échoue.
 */
export default function Motion() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) return;

    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add("rv-in");
          io.unobserve(e.target);
        }
      }
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });

    const scan = () => {
      document.querySelectorAll<HTMLElement>(REVEAL).forEach((el) => {
        if (el.dataset.rv) return;
        el.dataset.rv = "1";
        // Seuls les blocs encore sous l'écran sont animés : rien ne « clignote » au chargement.
        if (el.getBoundingClientRect().top > window.innerHeight * 0.92) {
          el.classList.add("rv");
          io.observe(el);
        }
      });
    };
    scan();
    const mo = new MutationObserver(() => requestAnimationFrame(scan));
    mo.observe(document.body, { childList: true, subtree: true });

    let current: HTMLElement | null = null;
    const move = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse") return;
      const el = (ev.target as HTMLElement).closest?.(TILT) as HTMLElement | null;
      if (current && current !== el) { current.style.removeProperty("--rx"); current.style.removeProperty("--ry"); }
      current = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width - 0.5;
      const y = (ev.clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--rx", `${(-y * 6).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${(x * 8).toFixed(2)}deg`);
    };
    const leave = () => { if (current) { current.style.removeProperty("--rx"); current.style.removeProperty("--ry"); current = null; } };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => { io.disconnect(); mo.disconnect(); document.removeEventListener("pointermove", move); document.removeEventListener("pointerleave", leave); };
  }, []);
  return null;
}

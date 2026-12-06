"""EcoPilot — routage sobre des requêtes IA (application Streamlit).

Lancement : streamlit run app.py
"""
from __future__ import annotations

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from core import config
from core.data import benchmark_coverage, load_catalog, snapshot_date
from core.impact import compute_impacts, formula_check
from core.nlp import LANG_LABELS, PromptAnalyzer
from core.router import route

st.set_page_config(page_title="EcoPilot", page_icon="🌱", layout="wide")

# ----------------------------------------------------------------- palette (validée, cf. skill dataviz)
BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"   # créneaux catégoriels 1-3
INK, INK2, GRID, AXIS, MUTED = "#191919", "#666666", "#e7e7e7", "#c2c2c2", "#b5b5b5"
FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'

TASK_LABELS = {k: v["label"] for k, v in config.TASKS.items()}
LENGTH_LABELS = {"Short": "Courte (~300 tokens)", "Medium": "Moyenne (~1 000 tokens)", "Long": "Longue (~1 500 tokens)"}
BENCH_LABELS = {
    "livecodebench": "LiveCodeBench", "aime2025": "AIME 2025", "gpqa": "GPQA Diamond", "ifbench": "IFBench",
    "lcr": "AA-LCR", "tau2": "τ²-Bench", "mmmu": "MMMU-Pro", "intelligence": "Intelligence Index",
}
EXAMPLES = {
    "🇬🇧 Code": "Write a Python function that removes duplicates from a list while keeping the order",
    "🇫🇷 Maths": "Calcule l'intégrale de x² sin(x) entre 0 et π et explique chaque étape",
    "🇸🇦 Arabe": "ما هي عاصمة اليابان؟",
    "🇹🇳 Derja": "chnowa a7sen tari9a bech nrevisi l examen mta3 physique ?",
}


def style(fig: go.Figure, height: int = 420) -> go.Figure:
    fig.update_layout(
        template="plotly_white", height=height, font=dict(family=FONT, color=INK, size=13),
        margin=dict(l=10, r=10, t=40, b=10), paper_bgcolor="white", plot_bgcolor="white",
        legend=dict(orientation="h", yanchor="bottom", y=1.02, x=0, font=dict(color=INK2)),
        hoverlabel=dict(bgcolor="white", font=dict(family=FONT, color=INK)),
    )
    fig.update_xaxes(gridcolor=GRID, linecolor=AXIS, tickfont=dict(color=INK2), title_font=dict(color=INK2), zeroline=False)
    fig.update_yaxes(gridcolor=GRID, linecolor=AXIS, tickfont=dict(color=INK2), title_font=dict(color=INK2), zeroline=False)
    return fig


def pct(x: float) -> str:
    return "—" if x is None or pd.isna(x) else f"{x:.0%}"


# ----------------------------------------------------------------- ressources
@st.cache_data(show_spinner=False)
def catalog() -> pd.DataFrame:
    return load_catalog()


@st.cache_resource(show_spinner="Entraînement du classifieur de tâche…")
def analyzer() -> PromptAnalyzer:
    return PromptAnalyzer("logreg").fit()


def read_result(name: str) -> pd.DataFrame | None:
    path = config.RESULTS_DIR / name
    return pd.read_csv(path) if path.exists() else None


# ----------------------------------------------------------------- graphiques partagés
def pareto_chart(r, title: str = "") -> go.Figure:
    c = r.candidates
    bench = r.benchmark
    fig = go.Figure()
    others = c[~c["pareto"]]
    fig.add_trace(go.Scatter(
        x=others["rel_impact"], y=others[bench], mode="markers", name="Autres modèles",
        marker=dict(size=9, color=MUTED, line=dict(color="white", width=2)),
        customdata=others[["Model", "latency_p95"]], hovertemplate="<b>%{customdata[0]}</b><br>Score %{y:.0f}"
        "<br>Impact %{x:.1%} de la réf. A<br>Latence P95 %{customdata[1]:.0f} s<extra></extra>",
    ))
    front = c[c["pareto"]].sort_values("rel_impact")
    fig.add_trace(go.Scatter(
        x=front["rel_impact"], y=front[bench], mode="lines+markers", name="Frontière de Pareto",
        line=dict(color=BLUE, width=2, shape="hv"), marker=dict(size=9, color=BLUE, line=dict(color="white", width=2)),
        customdata=front[["Model", "latency_p95"]], hovertemplate="<b>%{customdata[0]}</b><br>Score %{y:.0f}"
        "<br>Impact %{x:.1%} de la réf. A<br>Latence P95 %{customdata[1]:.0f} s<extra></extra>",
    ))
    ref = c[c["Model"] == r.ref_a["Model"]]
    if not ref.empty:
        fig.add_trace(go.Scatter(
            x=ref["rel_impact"], y=ref[bench], mode="markers+text", name=f"Référence A ({config.REFERENCE_MODEL})",
            marker=dict(size=13, color=AQUA, symbol="diamond", line=dict(color="white", width=2)),
            text=["Réf. A"], textposition="middle left", textfont=dict(color=INK2),
            hovertemplate=f"<b>{config.REFERENCE_MODEL}</b><br>Score %{{y:.0f}}<extra></extra>",
        ))
    if r.choice is not None:
        fig.add_trace(go.Scatter(
            x=[r.choice["rel_impact"]], y=[r.choice[bench]], mode="markers+text", name="Choix EcoPilot",
            marker=dict(size=16, color=ORANGE, symbol="star", line=dict(color="white", width=2)),
            text=[r.choice["Model"]], textposition="top center", textfont=dict(color=INK),
            hovertemplate=f"<b>{r.choice['Model']}</b><br>Score %{{y:.0f}}<br>Impact %{{x:.1%}}<extra></extra>",
        ))
    fig.add_hline(y=r.threshold, line=dict(color=INK2, width=1, dash="dot"),
                  annotation_text=f"Seuil de qualité ({r.threshold:.0f})", annotation_font_color=INK2,
                  annotation_position="bottom right")
    fig.update_xaxes(type="log", title="Impact relatif (fraction de la référence A, échelle log) — plus à gauche = plus sobre",
                     tickformat=".0%")
    fig.update_yaxes(title=f"Score {BENCH_LABELS.get(bench, bench)} — plus haut = meilleur")
    fig.update_layout(title=dict(text=title, font=dict(size=15)))
    return style(fig)


def carbon_water_chart(r) -> go.Figure:
    c = r.candidates
    fig = go.Figure()
    fig.add_trace(go.Scatter(
        x=c["C"], y=c["W"], mode="markers", name="Modèles candidats",
        marker=dict(size=9, color=MUTED, line=dict(color="white", width=2)),
        customdata=c[["Model", "Host"]],
        hovertemplate="<b>%{customdata[0]}</b> (%{customdata[1]})<br>CO₂ %{x:.2f} g<br>Eau %{y:.1f} mL<extra></extra>",
    ))
    a = r.ref_a
    fig.add_trace(go.Scatter(x=[a["C"]], y=[a["W"]], mode="markers", name=f"Référence A ({config.REFERENCE_MODEL})",
                             marker=dict(size=13, color=AQUA, symbol="diamond", line=dict(color="white", width=2)),
                             hovertemplate=f"<b>{a['Model']}</b><br>CO₂ %{{x:.2f}} g<br>Eau %{{y:.1f}} mL<extra></extra>"))
    if r.choice is not None:
        ch = r.choice
        fig.add_trace(go.Scatter(x=[ch["C"]], y=[ch["W"]], mode="markers", name="Choix EcoPilot",
                                 marker=dict(size=16, color=ORANGE, symbol="star", line=dict(color="white", width=2)),
                                 hovertemplate=f"<b>{ch['Model']}</b><br>CO₂ %{{x:.2f}} g<br>Eau %{{y:.1f}} mL<extra></extra>"))
        fig.add_annotation(x=np.log10(ch["C"]), y=np.log10(ch["W"]), ax=np.log10(a["C"]), ay=np.log10(a["W"]),
                           xref="x", yref="y", axref="x", ayref="y", showarrow=True, arrowhead=2, arrowwidth=2,
                           arrowcolor=INK2, text="")
    fig.update_xaxes(type="log", title="CO₂ par requête (g, échelle log)")
    fig.update_yaxes(type="log", title="Eau par requête (mL, échelle log)")
    fig.update_layout(title=dict(text="Plan carbone – eau", font=dict(size=15)))
    return style(fig)


def sidebar_settings(prefix: str) -> dict:
    st.sidebar.markdown("### Préférences")
    mode = st.sidebar.select_slider("Mode qualité", options=list(config.MODES), value=config.DEFAULT_MODE, key=f"{prefix}_mode",
                                    help="Fraction du meilleur score exigée : Éco 80 %, Équilibré 90 %, Performance 97 %.")
    priority = st.sidebar.radio("Priorité environnementale", list(config.PRIORITIES), key=f"{prefix}_prio", horizontal=True)
    latency = st.sidebar.slider("Budget de latence P95 (s)", 5, 300, int(config.DEFAULT_LATENCY_BUDGET_S), 5, key=f"{prefix}_lat")
    concise = st.sidebar.toggle("Mode concis (réponse −25 % de tokens)", key=f"{prefix}_concise",
                                help="Consigne de concision (Hoxha et al., 2025). Gain réel 8 à 17 % : le temps de réflexion domine.")
    return dict(mode=mode, priority=priority, latency_budget_s=float(latency), concise=concise)


# ================================================================= page 1 : assistant
def page_assistant() -> None:
    st.title("🌱 Assistant de routage")
    st.caption("Décrivez votre requête : EcoPilot détecte la langue et la tâche, puis recommande le modèle le plus sobre "
               "qui garantit la qualité demandée.")
    prefs = sidebar_settings("a")

    cols = st.columns(len(EXAMPLES))
    for col, (label, text) in zip(cols, EXAMPLES.items()):
        if col.button(label, width="stretch"):
            st.session_state["prompt"] = text
    prompt = st.text_area("Votre requête (anglais, français, arabe ou derja)", key="prompt", height=110,
                          placeholder="Ex. : Écris une fonction Python qui trie une liste de dictionnaires par date")
    has_image = st.checkbox("La requête contient une image")
    if not prompt.strip():
        st.info("Saisissez une requête ou choisissez un exemple.")
        return

    a = analyzer().analyze(prompt, has_image=has_image)
    with st.expander("Analyse de la requête (NLP)", expanded=True):
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("Langue", a.lang_label)
        c2.metric("Tâche", a.task_label)
        c3.metric("Confiance", pct(a.confidence))
        c4.metric("Longueur attendue", a.length)
        if a.rule:
            st.caption(f"Règle : {a.rule}")
        probas = pd.Series(a.probas).sort_values(ascending=False).head(3)
        st.caption("Tâches les plus probables : " + " · ".join(f"{TASK_LABELS[t]} {p:.0%}" for t, p in probas.items()))
        o1, o2, o3 = st.columns(3)
        task = o1.selectbox("Corriger la tâche", list(TASK_LABELS), index=list(TASK_LABELS).index(a.task),
                            format_func=TASK_LABELS.get)
        length = o2.selectbox("Corriger la longueur", config.LENGTHS, index=config.LENGTHS.index(a.length),
                              format_func=LENGTH_LABELS.get)
        lang = o3.selectbox("Corriger la langue", list(LANG_LABELS), index=list(LANG_LABELS).index(a.lang),
                            format_func=LANG_LABELS.get)
    corrected = task != a.task
    r = route(catalog(), task, length=length, lang=lang,
              confidence=1.0 if corrected else a.confidence, task_probas=None if corrected else a.probas, **prefs)

    if r.choice is None:
        st.error(r.explanation())
        return
    ch = r.choice
    sa, sb = r.savings(r.ref_a), r.savings(r.ref_b)
    with st.container(border=True):
        st.markdown(f"#### Modèle recommandé : **{ch['Model']}**")
        st.caption(f"{ch['Company']} · hébergé chez {ch['Host']} · score {BENCH_LABELS.get(r.benchmark, r.benchmark)} "
                   f"{ch[r.benchmark]:.0f} (meilleur : {r.best_score:.0f}) · latence P95 {ch['latency_p95']:.0f} s")
        m = st.columns(4)
        m[0].metric("Énergie / requête", f"{ch['E']:.2f} Wh", f"-{sa['énergie']:.0%} vs réf. A", delta_color="inverse")
        m[1].metric("CO₂ / requête", f"{ch['C']:.2f} g", f"-{sa['co2']:.0%} vs réf. A", delta_color="inverse")
        m[2].metric("Eau / requête", f"{ch['W']:.1f} mL", f"-{sa['eau']:.0%} vs réf. A", delta_color="inverse")
        m[3].metric("Qualité conservée vs réf. A", pct(r.quality_retained(r.ref_a)))
        st.markdown(r.explanation())
        st.caption(f"Référence A = {config.REFERENCE_MODEL} (modèle haut de gamme par défaut). "
                   f"Référence B = {r.ref_b['Model']} (meilleur sur {BENCH_LABELS.get(r.benchmark, r.benchmark)}) : "
                   f"gain énergie {pct(sb['énergie'])}, CO₂ {pct(sb['co2'])}, eau {pct(sb['eau'])}.")
        for note in r.notes:
            st.warning(note, icon="⚠️")

    left, right = st.columns([3, 2])
    left.plotly_chart(pareto_chart(r, "Qualité contre impact : où se situe le choix"), width="stretch")
    alt = r.candidates[r.candidates["feasible"]].head(6)
    right.markdown("**Alternatives qui respectent les contraintes**")
    right.dataframe(
        alt[["Model", r.benchmark, "E", "C", "W", "latency_p95"]].rename(columns={
            "Model": "Modèle", r.benchmark: "Score", "E": "Wh", "C": "g CO₂", "W": "mL eau", "latency_p95": "P95 (s)"}),
        hide_index=True, width="stretch",
        column_config={"Wh": st.column_config.NumberColumn(format="%.2f"), "g CO₂": st.column_config.NumberColumn(format="%.2f"),
                       "mL eau": st.column_config.NumberColumn(format="%.1f"), "P95 (s)": st.column_config.NumberColumn(format="%.0f"),
                       "Score": st.column_config.NumberColumn(format="%.0f")},
    )


# ================================================================= page 2 : tableau de bord
def page_dashboard() -> None:
    st.title("📊 Tableau de bord des modèles")
    prefs = sidebar_settings("d")
    c1, c2 = st.columns(2)
    task = c1.selectbox("Tâche", list(TASK_LABELS), format_func=TASK_LABELS.get)
    length = c2.selectbox("Longueur de réponse", config.LENGTHS, index=config.LENGTHS.index(config.TASKS[task]["length"]),
                          format_func=LENGTH_LABELS.get)
    r = route(catalog(), task, length=length, **prefs)
    st.caption(f"{len(r.candidates)} modèles ont un score {BENCH_LABELS.get(r.benchmark)} pour cette longueur · "
               f"instantané du {snapshot_date():%d/%m/%Y}")
    left, right = st.columns(2)
    left.plotly_chart(pareto_chart(r, "Frontière de Pareto qualité – impact"), width="stretch")
    right.plotly_chart(carbon_water_chart(r), width="stretch")

    st.markdown("**Classement (du plus sobre au moins sobre)**")
    tbl = r.candidates.assign(
        statut=np.select([r.candidates["selected"], r.candidates["feasible"], r.candidates["quality_ok"]],
                         ["★ choix", "✓ admissible", "latence trop élevée"], "qualité insuffisante"))
    st.dataframe(
        tbl[["statut", "Model", "Host", r.benchmark, "rel_impact", "E", "C", "W", "latency_p95", "pareto"]].rename(columns={
            "Model": "Modèle", "Host": "Hébergeur", r.benchmark: "Score", "rel_impact": "Impact relatif",
            "E": "Wh", "C": "g CO₂", "W": "mL eau", "latency_p95": "P95 (s)", "pareto": "Pareto"}),
        hide_index=True, width="stretch", height=420,
        column_config={"Impact relatif": st.column_config.ProgressColumn(format="percent", min_value=0, max_value=1.5),
                       "Wh": st.column_config.NumberColumn(format="%.2f"), "g CO₂": st.column_config.NumberColumn(format="%.2f"),
                       "mL eau": st.column_config.NumberColumn(format="%.1f"), "P95 (s)": st.column_config.NumberColumn(format="%.0f"),
                       "Score": st.column_config.NumberColumn(format="%.0f")},
    )


# ================================================================= page 3 : simulateur entreprise
DEFAULT_TASK_MIX = {"general": 35, "code": 20, "instructions": 15, "science": 8, "math": 5, "long_context": 7,
                    "agentic": 5, "vision": 5}


def simulate(volume_per_day: float, task_mix: dict, length_mix: dict, prefs: dict, lang: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    cat = catalog()
    rows = []
    for task, t_share in task_mix.items():
        if t_share <= 0:
            continue
        lengths = {"Long": 1.0} if task == "long_context" else length_mix
        for length, l_share in lengths.items():
            if l_share <= 0:
                continue
            try:
                r = route(cat, task, length=length, lang=lang, **prefs)
            except ValueError:
                continue
            if r.choice is None:
                continue
            n = volume_per_day * 365 * t_share * l_share
            rows.append({"tâche": TASK_LABELS[task], "longueur": length, "modèle": r.choice["Model"], "requêtes_an": n,
                         "E_ref": n * r.ref_a["E"], "C_ref": n * r.ref_a["C"], "W_ref": n * r.ref_a["W"],
                         "E": n * r.choice["E"], "C": n * r.choice["C"], "W": n * r.choice["W"]})
    detail = pd.DataFrame(rows)
    totals = pd.DataFrame({
        "indicateur": ["Énergie (MWh/an)", "CO₂ (t/an)", "Eau (kL/an)"],
        "sans EcoPilot": [detail["E_ref"].sum() / 1e6, detail["C_ref"].sum() / 1e6, detail["W_ref"].sum() / 1e6],
        "avec EcoPilot": [detail["E"].sum() / 1e6, detail["C"].sum() / 1e6, detail["W"].sum() / 1e6],
    })
    totals["économie"] = totals["sans EcoPilot"] - totals["avec EcoPilot"]
    totals["gain"] = totals["économie"] / totals["sans EcoPilot"]
    return detail, totals


def page_simulator() -> None:
    st.title("🏢 Simulateur entreprise")
    st.caption(f"Projection annuelle : toutes les requêtes vont aujourd'hui vers {config.REFERENCE_MODEL} (référence A) ; "
               "avec EcoPilot, chaque type de requête suit la politique de routage ci-dessous.")
    prefs = sidebar_settings("s")
    c1, c2 = st.columns([1, 1])
    volume = c1.number_input("Requêtes par jour", min_value=100, max_value=100_000_000, value=50_000, step=1_000)
    lang = c2.selectbox("Langue dominante des utilisateurs", list(LANG_LABELS), index=1, format_func=LANG_LABELS.get)

    with st.expander("Répartition des requêtes par tâche et par longueur", expanded=False):
        cols = st.columns(4)
        raw_mix = {t: cols[i % 4].number_input(f"{TASK_LABELS[t]} (%)", 0, 100, DEFAULT_TASK_MIX[t], key=f"mix_{t}")
                   for i, t in enumerate(config.TASKS)}
        lc = st.columns(3)
        raw_len = {l: lc[i].number_input(f"{LENGTH_LABELS[l]} (%)", 0, 100, int(config.DEFAULT_LENGTH_MIX[l] * 100), key=f"len_{l}")
                   for i, l in enumerate(config.LENGTHS)}
        st.caption("Mélange de longueurs par défaut 70 / 25 / 5 (Hoxha et al., 2025). Les parts sont renormalisées à 100 %. "
                   "Les tâches « contexte long » sont toujours en réponse longue.")
    if sum(raw_mix.values()) == 0 or sum(raw_len.values()) == 0:
        st.error("Les répartitions ne peuvent pas être nulles.")
        return
    task_mix = {k: v / sum(raw_mix.values()) for k, v in raw_mix.items()}
    length_mix = {k: v / sum(raw_len.values()) for k, v in raw_len.items()}

    detail, totals = simulate(volume, task_mix, length_mix, prefs, lang)
    m = st.columns(3)
    for col, (_, row) in zip(m, totals.iterrows()):
        col.metric(row["indicateur"], f"{row['avec EcoPilot']:,.1f}".replace(",", " "),
                   f"-{row['gain']:.0%} ({row['économie']:,.1f} économisés)".replace(",", " "), delta_color="inverse")

    e, c, w = totals["économie"]
    st.markdown("**Ce que représente l'économie annuelle**")
    q = st.columns(4)
    q[0].metric("🏠 Foyers alimentés un an", f"{e / config.EQUIV_HOUSEHOLD_MWH:,.0f}".replace(",", " "))
    q[1].metric("🚗 Voitures retirées un an", f"{c / config.EQUIV_CAR_T:,.0f}".replace(",", " "))
    q[2].metric("🏊 Piscines olympiques", f"{w / config.EQUIV_POOL_KL:,.2f}".replace(",", " "))
    q[3].metric("💧 Personnes (eau potable, un an)", f"{w / config.EQUIV_DRINKING_KL:,.0f}".replace(",", " "))

    fig = go.Figure()
    fig.add_trace(go.Bar(name=f"Sans EcoPilot ({config.REFERENCE_MODEL})", x=totals["indicateur"], y=[1, 1, 1],
                         marker=dict(color=MUTED, cornerradius=4), customdata=totals["sans EcoPilot"],
                         hovertemplate="%{x}<br>%{customdata:,.1f}<extra>Sans EcoPilot</extra>"))
    fig.add_trace(go.Bar(name="Avec EcoPilot", x=totals["indicateur"], y=1 - totals["gain"],
                         marker=dict(color=BLUE, cornerradius=4), customdata=totals["avec EcoPilot"],
                         text=[f"−{g:.0%}" for g in totals["gain"]], textposition="outside", textfont=dict(color=INK),
                         hovertemplate="%{x}<br>%{customdata:,.1f}<extra>Avec EcoPilot</extra>"))
    fig.update_yaxes(tickformat=".0%", title="Indice (sans EcoPilot = 100 %)", range=[0, 1.15])
    fig.update_layout(barmode="group", bargap=0.35, bargroupgap=0.08, title=dict(text="Impact annuel indexé", font=dict(size=15)))

    left, right = st.columns([2, 3])
    left.plotly_chart(style(fig, 380), width="stretch")
    with right:
        st.markdown("**Budget environnemental annuel**")
        b1, b2 = st.columns(2)
        budget_c = b1.number_input("Budget CO₂ (t/an)", min_value=0.0, value=float(round(totals.loc[1, "sans EcoPilot"] * 0.3, 1)))
        budget_w = b2.number_input("Budget eau (kL/an)", min_value=0.0, value=float(round(totals.loc[2, "sans EcoPilot"] * 0.3, 1)))
        for label, val, budget, unit in [("CO₂", totals.loc[1, "avec EcoPilot"], budget_c, "t"),
                                         ("Eau", totals.loc[2, "avec EcoPilot"], budget_w, "kL")]:
            if val <= budget:
                st.success(f"✅ {label} : {val:,.1f} {unit} ≤ budget {budget:,.1f} {unit}".replace(",", " "))
            else:
                st.error(f"⛔ {label} : {val:,.1f} {unit} > budget {budget:,.1f} {unit} — passez en mode Éco ou "
                         f"activez le mode concis.".replace(",", " "))
        st.caption("Paradoxe de Jevons (Jegham et al., 2025) : un gain par requête ne suffit pas si le volume explose ; "
                   "le budget annuel garde le total sous contrôle.")

    st.markdown("**Politique de routage par tâche**")
    policy = detail.pivot_table(index="tâche", columns="longueur", values="modèle", aggfunc="first")
    st.dataframe(policy[[l for l in config.LENGTHS if l in policy.columns]], width="stretch")


# ================================================================= page 4 : résultats & méthode
def page_results() -> None:
    st.title("🔬 Résultats & méthode")
    gains, abl = read_result("gains_par_tache.csv"), read_result("ablation.csv")
    clf, sweep = read_result("classifieurs.csv"), read_result("seuil_confiance.csv")
    e2e = read_result("bout_en_bout_resume.csv")
    if gains is None:
        st.warning("Lancez d'abord `python -m scripts.evaluate` pour générer les résultats.")
        return

    eq = gains[gains["mode"] == config.DEFAULT_MODE].copy()
    k = st.columns(4)
    k[0].metric("Énergie économisée vs réf. A", pct(eq["gain_énergie_vs_A"].mean()))
    k[1].metric("CO₂ évité vs réf. A", pct(eq["gain_co2_vs_A"].mean()))
    k[2].metric("Eau économisée vs réf. A", pct(eq["gain_eau_vs_A"].mean()))
    k[3].metric("Énergie économisée vs réf. B", pct(eq["gain_énergie_vs_B"].mean()))
    st.caption(f"Mode {config.DEFAULT_MODE} : chaque choix atteint au moins 90 % du meilleur score de sa tâche "
               "(50 % pour les questions générales). Référence B = meilleur modèle sur le benchmark de la tâche.")

    tab1, tab2, tab3, tab4 = st.tabs(["Gains par tâche", "Ablation", "Classifieur NLP", "Méthode & limites"])
    with tab1:
        eq["label"] = eq["tâche"].map(TASK_LABELS)
        eq = eq.sort_values("gain_énergie_vs_A")
        fig = go.Figure()
        fig.add_trace(go.Bar(name="vs référence A (GPT-5 high)", y=eq["label"], x=eq["gain_énergie_vs_A"], orientation="h",
                             marker=dict(color=BLUE, cornerradius=4), customdata=eq[["choix"]],
                             hovertemplate="%{y}<br>Choix : %{customdata[0]}<br>Gain %{x:.0%}<extra>vs réf. A</extra>"))
        fig.add_trace(go.Bar(name="vs référence B (meilleur de la tâche)", y=eq["label"], x=eq["gain_énergie_vs_B"], orientation="h",
                             marker=dict(color=ORANGE, cornerradius=4), customdata=eq[["réf_B"]],
                             hovertemplate="%{y}<br>Réf. B : %{customdata[0]}<br>Gain %{x:.0%}<extra>vs réf. B</extra>"))
        fig.update_xaxes(tickformat=".0%", title="Énergie économisée par requête", range=[0, 1])
        fig.update_layout(barmode="group", bargap=0.3, bargroupgap=0.1,
                          title=dict(text="Énergie économisée par tâche (mode Équilibré)", font=dict(size=15)))
        st.plotly_chart(style(fig, 460), width="stretch")
        st.dataframe(gains, hide_index=True, width="stretch")
    with tab2:
        st.markdown("Contribution de chaque levier, en moyenne sur les 8 tâches (gain vs référence A).")
        a = abl.groupby("étape")[["gain_énergie_vs_A", "gain_co2_vs_A", "gain_eau_vs_A"]].mean().reset_index()
        st.dataframe(a.rename(columns={"gain_énergie_vs_A": "Énergie", "gain_co2_vs_A": "CO₂", "gain_eau_vs_A": "Eau"}),
                     hide_index=True, width="stretch",
                     column_config={c: st.column_config.NumberColumn(format="percent") for c in ["Énergie", "CO₂", "Eau"]})
        st.caption("Le levier principal est le choix du modèle. Le niveau de raisonnement apporte peu en moyenne "
                   "(les variantes « high » restent souvent sur la frontière de qualité) ; le mode concis ajoute ~1 point, "
                   "car le temps de réflexion (TTFT) domine la consommation des modèles de raisonnement.")
        st.dataframe(abl, hide_index=True, width="stretch")
    with tab3:
        if clf is not None:
            st.markdown("**Classification de la tâche** — TF-IDF n-grammes de caractères (2-5) + signaux, validation croisée "
                        "stratifiée 5 plis sur 195 prompts (8 tâches × 4 langues).")
            st.dataframe(clf.drop(columns="kind"), hide_index=True, width="stretch",
                         column_config={c: st.column_config.NumberColumn(format="%.3f") for c in clf.columns if c.startswith(("f1", "acc"))})
        if e2e is not None:
            st.markdown("**Bout en bout** : la décision prise avec la tâche *prédite* atteint-elle le seuil de la *vraie* tâche ?")
            st.dataframe(e2e.rename(columns={"Unnamed: 0": "langue"}), hide_index=True, width="stretch")
        if sweep is not None:
            fig = go.Figure()
            fig.add_trace(go.Scatter(x=sweep["seuil_confiance"], y=sweep["seuil_qualité_respecté"], mode="lines+markers+text",
                                     name="Décisions qui respectent la qualité", line=dict(color=BLUE, width=2),
                                     marker=dict(size=8), text=[""] * (len(sweep) - 1) + ["Qualité respectée"],
                                     textposition="top left", textfont=dict(color=INK2),
                                     hovertemplate="Seuil %{x:.2f}<br>Qualité respectée %{y:.1%}<extra></extra>"))
            fig.add_trace(go.Scatter(x=sweep["seuil_confiance"], y=sweep["gain_énergie_vs_A"], mode="lines+markers+text",
                                     name="Énergie économisée vs réf. A", line=dict(color=ORANGE, width=2), marker=dict(size=8),
                                     text=[""] * (len(sweep) - 1) + ["Énergie économisée"], textposition="bottom left",
                                     textfont=dict(color=INK2),
                                     hovertemplate="Seuil %{x:.2f}<br>Énergie économisée %{y:.1%}<extra></extra>"))
            fig.add_vline(x=config.CONFIDENCE_THRESHOLD, line=dict(color=INK2, dash="dot", width=1),
                          annotation_text=f"Seuil retenu {config.CONFIDENCE_THRESHOLD:.2f}", annotation_font_color=INK2)
            fig.update_yaxes(tickformat=".0%", range=[0.5, 1])
            fig.update_xaxes(title="Seuil de confiance de la règle de prudence")
            fig.update_layout(title=dict(text="Règle de prudence : compromis qualité – sobriété", font=dict(size=15)))
            st.plotly_chart(style(fig, 380), width="stretch")
        conf = read_result("langue_confusion.csv")
        if conf is not None:
            st.markdown("**Détection de langue** (règles : écriture arabe, marqueurs derja, arabizi, mots-outils)")
            st.dataframe(conf, hide_index=True)
            st.caption("Lexique construit sur ces mêmes prompts : exactitude optimiste, à confirmer sur des requêtes réelles.")
    with tab4:
        st.markdown(r"""
**Impact par requête** (Jegham et al., 2025 — méthodologie source du dataset)

$$E = \frac{TTFT + \frac{tokens}{débit}}{3600}\times\frac{(P_{GPU}U_{GPU}^{min} + P_{hors}U_{hors}) + (P_{GPU}U_{GPU}^{max} + P_{hors}U_{hors})}{2}\times PUE$$

$$CO_2 = E \times CIF \qquad Eau = \frac{E}{PUE}\times WUE_{site} + E \times WUE_{source}$$

**Décision** : parmi les modèles dont le score sur le benchmark de la tâche atteint *fraction × meilleur score*
et dont la latence P95 (= TTFT P95 + tokens / débit P5) respecte le budget, EcoPilot choisit celui qui minimise
l'**impact relatif** = moyenne pondérée de E/E_A, CO₂/CO₂_A, Eau/Eau_A (poids selon la priorité choisie).

**Règle de prudence** : si la confiance du classifieur est < seuil, le modèle doit aussi atteindre le seuil de qualité
sur chaque tâche plausible (tâches les plus probables jusqu'à 80 % de probabilité cumulée, 3 au plus).

**Langue** : aucun benchmark ne mesure l'arabe ni la derja → seuil de qualité relevé de 5 points.
""")
        chk = formula_check(catalog())
        st.markdown("**Vérification sur le dataset** (ratio médian formule / dataset) : "
                    f"énergie {chk['energie_formule_vs_dataset']:.3f} · CO₂ {chk['co2_formule_vs_dataset']:.3f} · "
                    f"eau {chk['eau_formule_vs_dataset']:.3f}")
        st.markdown("**Couverture des benchmarks** (% des modèles du dernier instantané)")
        st.dataframe(benchmark_coverage(catalog()).rename("couverture %"), width="stretch")
        st.markdown("""
**Limites**
- Les benchmarks mesurent surtout l'anglais : la qualité en arabe et en derja est approchée par un seuil plus strict.
- Les impacts excluent les GPU inactifs, la fabrication du matériel (Scope 3) et supposent un batch de 8 (Jegham et al.).
- Le mode concis est extrapolé par la formule (α = 0,75) ; son effet réel sur la qualité n'est pas mesuré ici.
- Le classifieur est entraîné sur 195 prompts écrits par l'équipe : à enrichir avec de vraies requêtes.
- EcoPilot recommande un modèle ; l'exécution via une passerelle API est une perspective.
- Le facteur « foyer » du dataset est ~10× trop élevé ; nous utilisons 10,79 MWh/foyer/an (Jegham et al.).
""")


PAGES = {
    "🌱 Assistant de routage": page_assistant,
    "📊 Tableau de bord des modèles": page_dashboard,
    "🏢 Simulateur entreprise": page_simulator,
    "🔬 Résultats & méthode": page_results,
}

st.sidebar.title("EcoPilot")
st.sidebar.caption("L'IA juste nécessaire : le modèle le plus sobre qui garantit la qualité.")
page = st.sidebar.radio("Navigation", list(PAGES), label_visibility="collapsed")
PAGES[page]()
st.sidebar.divider()
st.sidebar.caption(f"Données : {catalog()['Model'].nunique()} modèles · instantané du {snapshot_date():%d/%m/%Y} · "
                   "MindShift 3.0 — GDSC ENET'Com")

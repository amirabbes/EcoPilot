import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Brain, ChevronDown, Droplets, Factory, FileScan, ImageDown, Lightbulb, MapPin, MessageSquareText, Plus, ScanEye, Send, Sparkles,
  RefreshCw, ThumbsDown, ThumbsUp, Timer, Trophy, Zap,
} from "lucide-react";
import { api, type LangKey, type LengthKey, type ModelRow, type NetworkResult, type RouteResponse, type TaskKey } from "../api";
import { useApp } from "../context";
import { energy, LANG_FLAGS, LENGTH_LABELS, mass, num, pct, smart, volume } from "../format";
import PreferencesBar from "../components/PreferencesBar";
import { ParetoChart } from "../components/charts";
import ModelTable from "../components/ModelTable";
import { Badge, Callout, Card, CountUp, Empty, InfoTip, Meter, Select, Spinner } from "../components/ui";
import { AttachButton, AttachmentChip, useAttachment, VisionCard } from "../components/Vision";
import { NextStep, PageBanner } from "../components/Journey";
import { autoPrompt, HINT_LABELS, imageHint, QLANGS, type QLang } from "../autoPrompt";

const EXAMPLES: { flag: string; label: string; text: string }[] = [
  { flag: "EN", label: "Code", text: "Write a Python function that removes duplicates from a list while keeping the order" },
  { flag: "FR", label: "Maths", text: "Calcule l'intégrale de x² sin(x) entre 0 et π et explique chaque étape" },
  { flag: "AR", label: "Question simple", text: "ما هي عاصمة اليابان؟" },
  { flag: "TN", label: "Derja", text: "ktebli script python y9ra fichier csv w ya3mel moyenne" },
  { flag: "FR", label: "Long document", text: "Résume ce rapport annuel de 80 pages en détail, chapitre par chapitre" },
];

/** Images de test (générées par scripts/make_samples.py) avec une question adaptée. */
const SAMPLES: { file: string; label: string; tag: string; question: string }[] = [
  { file: "exercice-maths.jpg", label: "Exercice de maths", tag: "Image + maths", question: "Résous cette équation du second degré et explique chaque étape" },
  { file: "graphique-ventes.png", label: "Graphique", tag: "Image + code", question: "Écris le code Python qui reproduit ce graphique" },
  { file: "facture.png", label: "Facture", tag: "Document", question: "Quel est le montant total TTC de cette facture ?" },
  { file: "paysage.jpg", label: "Paysage", tag: "Photo", question: "Décris cette photo" },
  { file: "panneau.jpg", label: "Panneau (derja)", tag: "Photo + derja", question: "chnowa mektoub fi taswira hethi ?" },
];

interface Overrides { task?: TaskKey; length?: LengthKey; lang?: LangKey }
interface Query { prompt: string; hasImage: boolean; nonce: number }

function SavingTile({ kind, icon, label, unit, refValue, value, saving }: {
  kind: "energy" | "co2" | "water"; icon: ReactNode; label: string; unit: (v: number) => string;
  refValue: number; value: number; saving: number | undefined;
}) {
  return (
    <div className="tile saving-tile tilt">
      <span className="row" style={{ gap: 8 }}><span className={`icon-tile t-${kind}`} style={{ width: 30, height: 30, borderRadius: 9 }}>{icon}</span><b>{label}</b></span>
      <span className={`big-num v-${kind}`}><CountUp value={saving ?? 0} format={(v) => `−${pct(v)}`} /></span>
      <div className="bars">
        <div className="minibar"><span>Réf. A</span><div className="track"><div className="fill" style={{ width: "100%", background: "var(--axis)" }} /></div><span className="tabular">{unit(refValue)}</span></div>
        <div className="minibar"><span><b style={{ color: "var(--text)" }}>EcoPilot</b></span><div className="track"><div className="fill" style={{ width: `${Math.max(2, (value / refValue) * 100)}%`, background: `var(--${kind})` }} /></div><b className="tabular">{unit(value)}</b></div>
      </div>
    </div>
  );
}

export default function Assistant() {
  const { meta, prefs, toast, setJourney } = useApp();
  const [params, setParams] = useSearchParams();
  const [prompt, setPrompt] = useState("");       // côté gauche : texte seul (LLM)
  const [imgPrompt, setImgPrompt] = useState(""); // côté droit : question sur l'image (VLM)
  // Côté choisi : l'autre est flouté (un clic dessus le réactive).
  const [side, setSide] = useState<"text" | "image" | null>(null);
  const { att, busy: imgBusy, attach, clear } = useAttachment();

  // Question proposée automatiquement pour l'image jointe (modifiable avant l'envoi).
  const [qLang, setQLang] = useState<QLang>("fr");
  const [variant, setVariant] = useState(0);
  const [autoQ, setAutoQ] = useState(true);   // le champ contient une suggestion (ou est vide)
  const skipAuto = useRef(false);              // image d'exemple : on garde sa question
  const hint = att?.info && !att.error ? imageHint(att.file.name, att.info.kind) : null;
  useEffect(() => {
    if (!hint) return;
    if (skipAuto.current) { skipAuto.current = false; return; }
    if (autoQ) setImgPrompt(autoPrompt(hint, qLang, variant));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hint, att?.file, qLang, variant]);
  useEffect(() => { if (att) setSide("image"); }, [att?.file]); // eslint-disable-line react-hooks/exhaustive-deps
  const clearImage = () => { clear(); if (autoQ) setImgPrompt(""); setVariant(0); };
  const [dragging, setDragging] = useState(false);
  const [sampleBusy, setSampleBusy] = useState<string | null>(null);
  const imageReady = !!att?.info && !att.error;
  const [overrides, setOverrides] = useState<Overrides>({});
  const [query, setQuery] = useState<Query | null>(null);
  const [data, setData] = useState<RouteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rated, setRated] = useState<boolean | null>(null);
  // Identifiant (éventuellement encore en vol) de la requête enregistrée pour la soumission courante :
  // les recalculs suivants (réglages, corrections) mettent à jour CET enregistrement, jamais de doublon.
  const saved = useRef<{ nonce: number; id: Promise<number | null> } | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    if (!query) return;
    const call = ++latest.current;
    const previous = saved.current?.nonce === query.nonce ? saved.current.id : null;
    setLoading(true);
    setError(null);
    const id = (async () => {
      const reuseId = previous ? await previous : null;
      const res = await api.route({ prompt: query.prompt, has_image: query.hasImage, ...prefs, ...overrides, request_id: reuseId });
      if (call === latest.current) setData(res);
      return res.request_id;
    })();
    saved.current = { nonce: query.nonce, id: id.catch(() => previous ?? null) };
    id.catch((e: Error) => call === latest.current && setError(e.message))
      .finally(() => call === latest.current && setLoading(false));
  }, [query, prefs, overrides]);

  const launch = (text: string, hasImage: boolean) => {
    setSide(hasImage ? "image" : "text");
    setOverrides({});
    setRated(null);
    setQuery((q) => ({ prompt: text, hasImage, nonce: (q?.nonce ?? 0) + 1 }));
  };
  const submit = (text = prompt) => {
    if (!text.trim()) return;
    launch(text, false);
  };
  const submitImage = () => {
    if (!imageReady) return;
    launch(imgPrompt.trim() || "Décris cette image en détail.", true);
  };

  /** Charge une image d'exemple, remplit la question associée et lance l'analyse. */
  const trySample = async (s: (typeof SAMPLES)[number]) => {
    setSampleBusy(s.file);
    try {
      const blob = await (await fetch(`/samples/${s.file}`)).blob();
      skipAuto.current = true;
      setAutoQ(true);
      const ok = await attach(new File([blob], s.file, { type: blob.type || (s.file.endsWith(".png") ? "image/png" : "image/jpeg") }));
      setImgPrompt(s.question);
      if (ok) launch(s.question, true);
    } catch {
      toast("Image d'exemple introuvable : lancez « npm run build » ou « python -m scripts.make_samples ».");
    } finally {
      setSampleBusy(null);
    }
  };

  // Requête transmise depuis l'accueil (?q=...) : on la lance directement.
  useEffect(() => {
    const q = params.get("q");
    if (q) {
      setPrompt(q);
      submit(q);
      setParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendFeedback = async (useful: boolean) => {
    if (!data) return;
    await api.feedback(data.request_id, { useful });
    setRated(useful);
    toast(useful ? "Merci ! Avis enregistré." : "Merci ! Corrigez la tâche ci-dessous si besoin.");
  };

  // Nouvelle requête : on descend jusqu'au résultat (pas lors d'une simple correction des réglages).
  const resultRef = useRef<HTMLDivElement>(null);
  const shownNonce = useRef(0);
  useEffect(() => {
    if (!data || !query || shownNonce.current === query.nonce) return;
    shownNonce.current = query.nonce;
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [data, query]);

  const r = data?.result;
  const a = data?.analysis;

  // Aperçu de l'étape 3 : la meilleure région pour exécuter cette requête.
  const [net, setNet] = useState<NetworkResult | null>(null);
  useEffect(() => {
    if (!data?.result.choice) { setNet(null); return; }
    let alive = true;
    const res = data.result, an = data.analysis;
    const corrected = res.task !== an.task;
    api.network({ ...prefs, task: res.task, length: res.length, lang: res.lang,
      confidence: corrected ? 1 : an.confidence,
      task_probas: corrected ? null : Object.fromEntries(an.probas.map((p) => [p.task, p.p])),
      required_tasks: corrected ? [] : an.required_tasks ?? [] })
      .then((n) => alive && setNet(n)).catch(() => alive && setNet(null));
    return () => { alive = false; };
  }, [data, prefs]);
  const ch = r?.choice;
  const refName = meta?.reference_model ?? "GPT-5 (high)";

  // Mémorise le résultat pour les étapes suivantes (comparaison, projection, bilan).
  useEffect(() => {
    if (!data?.result.choice || !data.result.savings_vs_a) return;
    const res = data.result, c = res.choice!, s = res.savings_vs_a!;
    setJourney({
      analysis: {
        prompt: query?.prompt ?? "", task: res.task, task_label: res.task_label, lang: res.lang,
        lang_label: meta?.languages.find((l) => l.key === res.lang)?.label ?? res.lang, length: res.length,
        model: c.model, host: c.host, benchmark_label: res.benchmark_label, quality: res.quality_retained_vs_a,
        ref_model: refName, savings: { energy: s.energy, co2: s.co2, water: s.water }, latency_p95: c.latency_p95,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  // Projection : 1 000 requêtes de ce type par jour pendant un an.
  const yearly = (refV: number, v: number) => (refV - v) * 1000 * 365;

  const required = a?.required_tasks ?? [];
  const textLabel = a?.text_task_label;
  const ocrTip = !!(query?.hasImage && att?.info?.kind === "document" && (!a?.text_task || a.text_task === "vision" || a.text_task === "general"));

  return (
    <div className="page">
      <PageBanner step={1} title="Quel modèle d'IA pour ma requête ?">
        Texte seul (LLM) ou image + question (VLM) : EcoPilot choisit le modèle le plus sobre qui garde la qualité.
      </PageBanner>
      <div className="mode-split">
        {/* ---------------- gauche : texte seul (LLM) */}
        <section className={`card mode-card mode-text ${side === "text" ? "is-active" : side === "image" ? "is-dimmed" : ""}`}
          data-switch="Passer au texte seul (LLM)"
          onPointerDownCapture={() => setSide("text")} onFocusCapture={() => setSide("text")}>
          <header className="mode-head">
            <span className="mode-icon"><MessageSquareText size={20} aria-hidden /></span>
            <div><span className="mode-kicker">LLM</span><h2>Texte seul</h2></div>
          </header>
          <textarea
            className="textarea" value={prompt} dir="auto" rows={5}
            placeholder="Écrivez votre requête…"
            aria-label="Requête texte"
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(); }}
          />
          <div className="row mode-examples">
            {EXAMPLES.map((ex) => (
              <button key={ex.text} className="chip" onClick={() => { setPrompt(ex.text); submit(ex.text); }}>
                <span className="lang-tag">{ex.flag}</span>{ex.label}
              </button>
            ))}
          </div>
          <button className="btn btn-primary btn-lg mode-go" onClick={() => submit()} disabled={!prompt.trim() || loading} title="Ctrl + Entrée">
            {loading && query && !query.hasImage ? <Spinner /> : <Send size={17} aria-hidden />} Recommander un LLM
          </button>
        </section>

        {/* ---------------- droite : image + question (VLM) */}
        <section className={`card mode-card mode-image composer-card ${dragging ? "dragging" : ""} ${side === "image" ? "is-active" : side === "text" ? "is-dimmed" : ""}`}
          data-switch="Passer à image + question (VLM)"
          onPointerDownCapture={() => setSide("image")} onFocusCapture={() => setSide("image")}
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
          onDrop={(e) => { e.preventDefault(); setDragging(false); setSide("image"); const f = e.dataTransfer.files[0]; if (f) attach(f); }}>
          {dragging && <div className="drop-overlay"><ImageDown size={30} aria-hidden /><b>Déposez votre image ici</b></div>}
          <header className="mode-head">
            <span className="mode-icon"><ScanEye size={20} aria-hidden /></span>
            <div><span className="mode-kicker">VLM</span><h2>Image + question</h2></div>
            <InfoTip text="L'image dit SUR QUOI travailler, la question dit QUOI faire : le modèle choisi doit être bon sur les deux." />
          </header>
          {att ? <AttachmentChip att={att} busy={imgBusy} onRemove={clearImage} /> : (
            <label className="drop-zone">
              <ImageDown size={22} aria-hidden />
              <span><b>Glissez, collez ou choisissez une image</b></span>
              <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) attach(f); e.target.value = ""; }} />
            </label>
          )}
          <div className="q-tools">
            <div className="q-langs" role="group" aria-label="Langue de la question proposée">
              {QLANGS.map((l) => (
                <button key={l.key} type="button" className={`q-lang ${qLang === l.key ? "on" : ""}`} title={l.title} aria-pressed={qLang === l.key}
                  onClick={() => { setQLang(l.key); setAutoQ(true); }}>{l.label}</button>
              ))}
            </div>
            {hint && (autoQ ? (
              <span className="q-auto"><Sparkles size={13} aria-hidden /> Question proposée pour {HINT_LABELS[hint]} · modifiable</span>
            ) : <span className="q-auto is-edited">Question modifiée par vous</span>)}
            {hint && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAutoQ(true); setVariant((v) => v + 1); }} title="Proposer une autre question">
                <RefreshCw size={13} aria-hidden /> Autre idée
              </button>
            )}
          </div>
          <textarea
            className={`textarea ${hint && autoQ ? "is-auto" : ""}`} value={imgPrompt} dir="auto" rows={2}
            placeholder={att ? "Votre question sur cette image…" : "Joignez une image : une question adaptée sera proposée ici"}
            aria-label="Question sur l'image"
            onChange={(e) => { setImgPrompt(e.target.value); setAutoQ(e.target.value.trim() === ""); }}
            onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); attach(f); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submitImage(); }}
          />
          <div className="mini-samples" role="group" aria-label="Images d'exemple">
            {SAMPLES.map((s) => (
              <button key={s.file} type="button" className={`mini-sample ${att?.file.name === s.file ? "on" : ""}`} onClick={() => trySample(s)}
                disabled={!!sampleBusy} title={`${s.label} · « ${s.question} »`} aria-label={`Exemple : ${s.label}`}>
                <img src={`/samples/${s.file}`} alt="" loading="lazy" />
                {sampleBusy === s.file && <span className="sample-busy"><Spinner size={14} /></span>}
                <span className="mini-tag">{s.tag}</span>
              </button>
            ))}
          </div>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <AttachButton onFile={attach} />
            <button className="btn btn-primary btn-lg mode-go" onClick={submitImage} disabled={!imageReady || loading || imgBusy} title="Ctrl + Entrée">
              {loading && query?.hasImage ? <Spinner /> : <Send size={17} aria-hidden />} Recommander un VLM
            </button>
          </div>
        </section>
      </div>

      <PreferencesBar />

      {error && <Callout tone="critical">{error}</Callout>}

      {!data && !loading && !error && (
        <Card>
          <Empty icon={<Lightbulb size={30} />} title="Votre recommandation apparaîtra ici" />
        </Card>
      )}
      {!data && loading && <Card><div className="row" style={{ justifyContent: "center", padding: 30 }}><Spinner size={22} /></div></Card>}

      {a && r && (
        <div className="stack fade-in" style={{ gap: 20, opacity: loading ? 0.6 : 1, transition: "opacity .2s" }}>
          <div ref={resultRef} className={`result-mode ${query?.hasImage ? "is-image" : "is-text"}`}>
            {query?.hasImage ? <ScanEye size={16} aria-hidden /> : <MessageSquareText size={16} aria-hidden />}
            <b>{query?.hasImage ? "Résultat · Image + question (VLM)" : "Résultat · Texte seul (LLM)"}</b>
            <span className="result-q" dir="auto">« {query?.prompt} »</span>
          </div>
          {/* ---------------- recommandation */}
          {ch ? (
            <section className="card hero">
              <div className="stack" style={{ gap: 12 }}>
                <span className="hero-label"><Trophy size={14} aria-hidden /> Modèle recommandé</span>
                <div className="hero-model grad-num">{ch.model}</div>
                <div className="row">
                  <Badge tone="brand">{r.task_label}</Badge>
                  {required.length > 0 && <Badge tone="brand">+ {required.map((t) => meta?.tasks.find((x) => x.key === t)?.label ?? t).join(", ")}</Badge>}
                  <Badge>{ch.company}</Badge>
                  {ch.host !== ch.company && <Badge>{ch.host}</Badge>}
                  {r.fallback && <Badge tone="warning">Règle de prudence</Badge>}
                  {r.concise && <Badge>Concis</Badge>}
                </div>
                <div className="hero-nums">
                  <div className="hero-num">
                    <span className="hn-label"><Sparkles size={13} aria-hidden /> Qualité conservée
                      <InfoTip text={`Score sur ${r.benchmark_label} divisé par celui de ${refName} (réf. A). Au-dessus de 100 % : il fait mieux.`} /></span>
                    <span className="big-num v-good"><CountUp value={r.quality_retained_vs_a ?? 0} format={(v) => pct(v)} /></span>
                  </div>
                  <div className="hero-num">
                    <span className="hn-label"><Timer size={13} aria-hidden /> Délai P95</span>
                    <span className="big-num v-brand">{num(ch.latency_p95)} s</span>
                    <span className="hn-sub">réf. A : {num(r.ref_a.latency_p95)} s</span>
                  </div>
                </div>
                <div className="yearly">
                  <span className="hn-label">1 an · 1 000 requêtes/jour</span>
                  <span><b className="v-energy">{energy(yearly(r.ref_a.energy_wh, ch.energy_wh))}</b> · <b className="v-co2">{mass(yearly(r.ref_a.co2_g, ch.co2_g))} CO₂</b> · <b className="v-water">{volume(yearly(r.ref_a.water_ml, ch.water_ml))} d'eau</b> évités</span>
                </div>
                <div className="row" style={{ marginTop: 2 }}>
                  <button className={`btn btn-sm ${rated === true ? "btn-primary" : "btn-ghost"}`} onClick={() => sendFeedback(true)} aria-label="Recommandation utile"><ThumbsUp size={14} /> Utile</button>
                  <button className={`btn btn-sm ${rated === false ? "btn-primary" : "btn-ghost"}`} onClick={() => sendFeedback(false)} aria-label="Recommandation pas utile"><ThumbsDown size={14} /> Pas utile</button>
                </div>
              </div>
              <div className="hero-tiles">
                <SavingTile kind="energy" icon={<Zap size={15} />} label="Énergie" unit={(v) => `${smart(v)} Wh`} refValue={r.ref_a.energy_wh} value={ch.energy_wh} saving={r.savings_vs_a?.energy} />
                <SavingTile kind="co2" icon={<Factory size={15} />} label="CO₂" unit={(v) => `${smart(v)} g`} refValue={r.ref_a.co2_g} value={ch.co2_g} saving={r.savings_vs_a?.co2} />
                <SavingTile kind="water" icon={<Droplets size={15} />} label="Eau" unit={(v) => `${smart(v)} mL`} refValue={r.ref_a.water_ml} value={ch.water_ml} saving={r.savings_vs_a?.water} />
              </div>
            </section>
          ) : (
            <Callout tone="critical">{r.explanation}</Callout>
          )}

          {r.notes.filter((n) => !n.startsWith("Image + question")).map((n) => <Callout key={n} tone="warning">{n}</Callout>)}

          {/* ---------------- image + question : double contrainte */}
          {query?.hasImage && ch && (
            <section className="card mm-card">
              <h2 className="section-title"><ScanEye size={17} aria-hidden /> Image + question
                <InfoTip text="EcoPilot ne répond pas à la question : il choisit le modèle qui y répondra. L'image impose la vision ; la question ajoute sa propre tâche. Le modèle retenu doit passer les deux seuils de qualité." /></h2>
              <div className="mm-flow">
                <div className="mm-in tilt">
                  {att?.url ? <img src={att.url} alt="" /> : <ScanEye size={22} aria-hidden />}
                  <span className="hn-label">L'image · sur quoi</span>
                  <b>Vision</b>
                </div>
                <Plus size={20} aria-hidden className="mm-op" />
                <div className="mm-in tilt">
                  <MessageSquareText size={22} aria-hidden className="v-brand" />
                  <span className="hn-label">La question · quoi faire</span>
                  <b>{textLabel && a.text_task !== "vision" ? textLabel : "Lire l'image"}</b>
                  {a.text_confidence != null && <span className="hn-sub">certitude {pct(a.text_confidence)}</span>}
                </div>
                <span className="mm-op">=</span>
                <div className="mm-out tilt">
                  <Trophy size={20} aria-hidden />
                  <span className="hn-label">Modèle bon en</span>
                  <b>{required.length > 0 ? `vision + ${textLabel?.toLowerCase()}` : "vision"}</b>
                  <span className="mm-model">{ch.model}</span>
                </div>
              </div>
              {ocrTip && (
                <Callout tone="good">
                  <span><FileScan size={14} aria-hidden style={{ verticalAlign: -2 }} /> <b>Plus sobre encore :</b> pour lire un document, un OCR local (Tesseract) puis un petit modèle texte suffit souvent.</span>
                </Callout>
              )}
            </section>
          )}

          {query?.hasImage && att?.info && <VisionCard att={att} model={ch?.model ?? null} prompt={query.prompt} textTask={a.text_task} textTaskLabel={a.text_task_label} />}

          {ch && net?.best && (
            <div className="net-teaser s3">
              <span className="banner-icon sm"><MapPin size={18} aria-hidden /></span>
              <div className="next-body">
                <span className="next-eyebrow">Aperçu de l'étape 3 · Localiser</span>
                <span>
                  {net.same_model && net.same_model.choosable ? (
                    <><b>{net.same_model.model}</b> à <b>{net.same_model.city}</b> ({net.same_model.provider}) :
                      {" "}CO₂ <span className="tabular">{smart(ch.co2_g)} g</span> → <b className="v-co2">{smart(net.same_model.C)} g</b> · {num(net.same_model.rtt_ms ?? 0)} ms depuis {net.origin_label}</>
                  ) : (
                    <>Meilleure route depuis {net.origin_label} : <b>{net.best.model}</b> à <b>{net.best.choosable ? net.best.city : `réseau ${net.best.provider}`}</b>
                      {" "}· <b className="v-co2">{smart(net.best.C)} g CO₂</b></>
                  )}
                </span>
              </div>
            </div>
          )}

          {/* ---------------- analyse NLP */}
          <Card title={<><Brain size={17} aria-hidden /> Ce qu'EcoPilot a compris</>}
            subtitle="Analyse locale, sans IA générative. Corrigez si besoin : la recommandation se met à jour.">
            <div className="analysis">
              <div className="stack-sm">
                <span className="field-label">Langue</span>
                <Select<LangKey> ariaLabel="Langue" value={overrides.lang ?? a.lang}
                  options={(meta?.languages ?? []).map((l) => ({ value: l.key, label: `${LANG_FLAGS[l.key]} · ${l.label}` }))}
                  onChange={(lang) => setOverrides((o) => ({ ...o, lang }))} />
              </div>
              <div className="stack-sm">
                <span className="field-label">Type de tâche</span>
                <Select<TaskKey> ariaLabel="Tâche" value={overrides.task ?? a.task}
                  options={(meta?.tasks ?? []).map((t) => ({ value: t.key, label: t.label }))}
                  onChange={(task) => setOverrides((o) => ({ ...o, task, length: undefined }))} />
              </div>
              <div className="stack-sm">
                <span className="field-label"><span>Longueur de réponse <InfoTip text="Une réponse longue consomme plus : l'impact est calculé pour la longueur attendue." /></span></span>
                <Select<LengthKey> ariaLabel="Longueur" value={overrides.length ?? r.length}
                  options={(meta?.lengths ?? []).map((l) => ({ value: l.key, label: `${LENGTH_LABELS[l.key]} (~${num(l.output_tokens)} tokens)` }))}
                  onChange={(length) => setOverrides((o) => ({ ...o, length }))} />
              </div>
              <div className="stack-sm">
                <span className="field-label"><span>Certitude <InfoTip text={`Sous 50 %, règle de prudence : le modèle doit être bon sur toutes les tâches possibles. ${a.probas.slice(0, 3).map((p) => `${p.label} ${pct(p.p)}`).join(" · ")}`} /></span>
                  <b className={`tabular ${a.confidence < (meta?.confidence_threshold ?? 0.5) ? "v-energy" : "v-good"}`}>{pct(a.confidence)}</b></span>
                <Meter value={a.confidence} low={a.confidence < (meta?.confidence_threshold ?? 0.5)} />
              </div>
            </div>
            {a.rule && <div style={{ marginTop: 12 }}><Callout tone="info">{a.rule}</Callout></div>}
          </Card>

          {/* ---------------- détails techniques */}
          {ch && (
            <details className="details">
              <summary>
                <span className="row" style={{ gap: 10 }}>
                  <span className="icon-tile t-water" style={{ width: 30, height: 30, borderRadius: 9 }}><Sparkles size={15} aria-hidden /></span>
                  Pourquoi ce modèle ?
                  <span className="summary-pills"><Badge>{r.candidates.length} évalués</Badge><Badge tone="good">{r.candidates.filter((c) => c.feasible).length} admissibles</Badge></span>
                </span>
                <ChevronDown size={18} className="chev" aria-hidden />
              </summary>
              <div className="details-body">
                <Callout tone="info">{r.explanation}</Callout>
                <div className="table-wrap" style={{ maxHeight: "none" }}>
                  <table className="compare">
                    <thead><tr><th></th><th>{r.benchmark_label}</th><th>Énergie</th><th>CO₂</th><th>Eau</th><th>Délai P95</th></tr></thead>
                    <tbody>
                      {([
                        [`Réf. A · ${r.ref_a.model}`, r.ref_a, ""],
                        [`Réf. B · ${r.ref_b.model} (meilleur sur la tâche)`, r.ref_b, ""],
                        [`EcoPilot · ${ch.model}`, ch, "is-choice"],
                      ] as [string, ModelRow, string][]).map(([label, m, cls]) => (
                        <tr key={label} className={cls}>
                          <td>{label}</td>
                          <td className="tabular">{num(m.score)}</td>
                          <td className="tabular">{smart(m.energy_wh)} Wh</td>
                          <td className="tabular">{smart(m.co2_g)} g</td>
                          <td className="tabular">{smart(m.water_ml)} mL</td>
                          <td className="tabular">{num(m.latency_p95)} s</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="grid split">
                  <div>
                    <h3 style={{ marginBottom: 8 }}>Qualité contre impact <InfoTip text="Chaque point est un modèle. À gauche = plus sobre, en haut = meilleur. Le choix (étoile) est le point le plus à gauche au-dessus du seuil." /></h3>
                    <ParetoChart result={r} refModel={refName} height={320} />
                  </div>
                  <div>
                    <h3 style={{ marginBottom: 8 }}>Autres modèles admissibles</h3>
                    <ModelTable rows={r.candidates.filter((c) => c.feasible).slice(0, 12)} benchLabel={r.benchmark_label} compact />
                  </div>
                </div>
              </div>
            </details>
          )}

          {ch && (
            <NextStep step={2} to={`/modeles?task=${r.task}&length=${r.length}&lang=${r.lang}`} cta="Comparer"
              why={<>Situez <b>{ch.model}</b> parmi tous les modèles en {r.task_label.toLowerCase()}.</>} />
          )}
        </div>
      )}
    </div>
  );
}

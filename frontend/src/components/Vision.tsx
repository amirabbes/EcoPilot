import { useEffect, useRef, useState } from "react";
import { ArrowRight, Image as ImageIcon, ImagePlus, Lightbulb, ScanEye, X } from "lucide-react";
import { api, familyOf, type ImageInfo, type VisionFamily } from "../api";
import { num, pct } from "../format";
import { Badge, Callout, Card, InfoTip, Segmented, Spinner } from "./ui";

export interface Attachment { file: File; url: string; info: ImageInfo | null; error?: string }

const MAX_MB = 10;

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Lecture du fichier impossible."));
    r.readAsDataURL(file);
  });
}

/** Charge une image (fichier, glisser-déposer ou collage) et l'analyse côté serveur. */
export function useAttachment() {
  const [att, setAtt] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const current = useRef<string | null>(null);

  // Libère l'URL de prévisualisation au remplacement, au retrait et en quittant la page.
  const release = () => { if (current.current) URL.revokeObjectURL(current.current); current.current = null; };
  useEffect(() => release, []);

  const attach = async (file: File): Promise<boolean> => {
    if (!file.type.startsWith("image/")) {
      release();
      setAtt({ file, url: "", info: null, error: "Ce fichier n'est pas une image (PNG, JPEG, WebP, GIF ou BMP)." });
      return false;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      release();
      setAtt({ file, url: "", info: null, error: `Image trop lourde (${num(file.size / 1e6, 1)} Mo) : ${MAX_MB} Mo maximum.` });
      return false;
    }
    release();
    const url = URL.createObjectURL(file);
    current.current = url;
    setAtt({ file, url, info: null });
    setBusy(true);
    try {
      const info = await api.image(await readDataUrl(file));
      if (current.current === url) setAtt({ file, url, info });
      return current.current === url;
    } catch (e) {
      if (current.current === url) setAtt({ file, url, info: null, error: (e as Error).message });
      return false;
    } finally {
      if (current.current === url) setBusy(false);
    }
  };
  const clear = () => { release(); setAtt(null); setBusy(false); };
  return { att, busy, attach, clear };
}

/** Bouton « Joindre une image » + vignette de l'image jointe. */
export function AttachButton({ onFile }: { onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => input.current?.click()}>
        <ImagePlus size={16} aria-hidden /> Joindre une image
      </button>
      <input ref={input} type="file" accept="image/*" hidden aria-hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </>
  );
}

export function AttachmentChip({ att, busy, onRemove }: { att: Attachment; busy: boolean; onRemove: () => void }) {
  return (
    <div className={`attach-chip ${att.error ? "is-error" : ""}`}>
      {att.url ? <img src={att.url} alt="" /> : <span className="attach-ph"><ImageIcon size={18} aria-hidden /></span>}
      <div className="attach-meta">
        <b title={att.file.name}>{att.file.name}</b>
        <span className="small subtle">
          {att.error ? att.error
            : busy || !att.info ? <><Spinner size={12} /> Analyse de l'image…</>
              : <>{att.info.width} × {att.info.height} px · {att.info.format} · {num(att.info.size_kb)} Ko · {att.info.kind_label.split(" (")[0]}</>}
        </span>
      </div>
      <button type="button" className="btn btn-ghost icon-btn btn-sm" onClick={onRemove} aria-label="Retirer l'image"><X size={15} /></button>
    </div>
  );
}

/** Estimation grossière des tokens de texte : ~4 caractères par token (latin), ~2,5 en écriture arabe. */
export function textTokens(prompt: string): number {
  const arabic = (prompt.match(/[؀-ۿ]/g) ?? []).length;
  return Math.max(1, Math.round(arabic / 2.5 + (prompt.length - arabic) / 4));
}

/** L'image et la question vont-elles ensemble ? Règles simples sur la nature de l'image et la tâche de la question. */
function coherence(kind: ImageInfo["kind"], task: string | null | undefined, label: string | null | undefined): { ok: boolean; text: string } {
  const t = task ?? "vision";
  if (kind === "photo" && (t === "code" || t === "math"))
    return { ok: false, text: `La question demande des ${label?.toLowerCase() ?? t}, mais l'image ressemble à une photo : vérifiez qu'elle correspond bien à la question.` };
  if (kind === "document") return { ok: true, text: t === "math"
    ? "Document + calcul : le VLM lit l'énoncé dans l'image, puis raisonne pour répondre."
    : "Document + question : le VLM lit le texte de l'image (OCR intégré) et en extrait la réponse." };
  if (kind === "graphic") return { ok: true, text: t === "code"
    ? "Graphique + code : le VLM lit les valeurs et la forme du graphique, puis écrit le code qui le reproduit."
    : "Graphique ou capture : le VLM lit les textes, valeurs et formes, puis répond à la question." };
  return { ok: true, text: "Photo + question : le VLM repère les objets, textes et scènes de l'image, puis répond à la question." };
}

/** Explication pédagogique : comment un VLM lit l'image AVEC la question. */
export function VisionCard({ att, model, prompt, textTask, textTaskLabel }: {
  att: Attachment; model: string | null; prompt: string; textTask?: string | null; textTaskLabel?: string | null;
}) {
  const info = att.info!;
  const initial = familyOf(model);
  const [key, setKey] = useState<VisionFamily["key"]>(initial);
  useEffect(() => setKey(initial), [initial]);
  const fam = info.families.find((f) => f.key === key) ?? info.families[0];
  const max = Math.max(...info.families.map((f) => f.tokens));
  const [cols, rows] = fam.grid;
  const saving = fam.tokens > 0 ? 1 - fam.tokens_light / fam.tokens : 0;
  const dense = cols * rows > 120;
  const qTokens = textTokens(prompt);
  const total = fam.tokens + qTokens;
  const coh = coherence(info.kind, textTask, textTaskLabel);

  return (
    <Card title={<><ScanEye size={17} aria-hidden /> Comment le VLM lit votre image et votre question</>}
      subtitle="Un VLM redimensionne l'image, la découpe en morceaux et transforme chacun en « tokens visuels ». Ils sont placés avant les tokens de votre question : le modèle lit les deux d'un seul bloc.">
      <div className="stack">
        <Segmented<VisionFamily["key"]> label="Famille de modèle" value={key} onChange={setKey}
          options={info.families.map((f) => ({ value: f.key, label: <>{f.label.split(" (")[0]}{f.key === initial && " ★"}</>, title: f.label }))} />
        <div className="vision">
          <figure className="vision-figure">
            <div className="vision-frame" style={{ aspectRatio: `${info.width} / ${info.height}`, maxWidth: `${Math.round((420 * info.width) / info.height)}px` }}>
              <img src={att.url} alt="Image jointe" />
              <div className={`vision-grid ${dense ? "dense" : ""}`}
                style={{ backgroundSize: `${(fam.tile_px / fam.resized[0]) * 100}% ${(fam.tile_px / fam.resized[1]) * 100}%` }} aria-hidden />
            </div>
            <figcaption className="vision-cap">
              {cols} × {rows} = <b className="v-brand">{num(cols * rows)}</b> {cols * rows > 1 ? fam.unit.replace(/^(\S+)/, "$1s") : fam.unit}
            </figcaption>
          </figure>
          <ol className="vision-steps">
            <li><span className="vs-n">1</span><div><b>Redimensionnement</b>
              <span className="small muted">{info.width} × {info.height} px → {fam.resized[0]} × {fam.resized[1]} px</span></div></li>
            <li><span className="vs-n">2</span><div><b>Découpage</b>
              <span className="small muted">{fam.method}</span></div></li>
            <li><span className="vs-n">3</span><div><b>Encodeur de vision</b>
              <span className="small muted"><b className="tabular v-brand">{num(fam.tokens)}</b> tokens visuels</span></div></li>
            <li><span className="vs-n">4</span><div><b>Votre question</b>
              <span className="small muted" dir="auto">« {prompt} » → <b className="tabular v-q">≈ {num(qTokens)}</b> tokens de texte</span></div></li>
            <li><span className="vs-n">5</span><div><b>Lecture conjointe</b>
              <span className="small muted"><b className="tabular">{num(total)}</b> tokens lus ensemble : la question dit quoi chercher dans l'image</span></div></li>
          </ol>
        </div>

        <div className="seq">
          <b className="row" style={{ gap: 6 }}>Ce que lit le modèle, dans l'ordre
            <InfoTip text="Nombre de tokens de texte estimé à environ 4 caractères par token (2,5 pour l'arabe)." /></b>
          <div className="seq-bar" aria-hidden>
            <span className="seq-img" style={{ flexGrow: fam.tokens }}><ScanEye size={13} /> {num(fam.tokens)} image</span>
            <span className="seq-txt" style={{ flexGrow: Math.max(qTokens, total * 0.12) }}>{num(qTokens)} question</span>
          </div>
          <div className="seq-legend small">
            <span><i className="dot-img" /> Image : <b>sur quoi</b> travailler</span>
            <span><i className="dot-txt" /> Question : <b>quoi</b> faire{textTaskLabel && textTask !== "vision" ? <> ({textTaskLabel.toLowerCase()})</> : null}</span>
          </div>
          <Callout tone={coh.ok ? "info" : "warning"}>{coh.text}</Callout>
        </div>

        <div className="stack-sm">
          <b className="row" style={{ gap: 6 }}>Tokens visuels par famille
            <InfoTip text="Plus il y a de tokens, plus la lecture de l'image coûte en calcul, donc en énergie. Estimation d'après la documentation publique des fournisseurs. L'image n'est ni stockée ni envoyée à une IA." /></b>
          {info.families.map((f) => (
            <button type="button" key={f.key} className={`vbar ${f.key === key ? "on" : ""}`} onClick={() => setKey(f.key)}>
              <span className="vbar-label">{f.label}{f.key === initial && <Badge tone="brand">modèle recommandé</Badge>}</span>
              <span className="track"><span className="fill" style={{ width: `${Math.max(2, (f.tokens / max) * 100)}%` }} /></span>
              <b className="tabular">{num(f.tokens)}</b>
            </button>
          ))}
        </div>

        {saving > 0.05 ? (
          <Callout tone="good">
            <span><Lightbulb size={14} aria-hidden style={{ verticalAlign: -2 }} /> <b>Astuce sobriété :</b> réduire l'image à {info.light_size[0]} × {info.light_size[1]} px
              {" "}fait passer la lecture de <b>{num(fam.tokens)}</b> <ArrowRight size={12} aria-hidden /> <b>{num(fam.tokens_light)} tokens</b> (<b className="v-good">−{pct(saving)}</b>).</span>
          </Callout>
        ) : (
          <Callout tone="info">Résolution déjà sobre.</Callout>
        )}
      </div>
    </Card>
  );
}

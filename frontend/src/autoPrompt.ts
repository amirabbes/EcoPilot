/**
 * Question proposée automatiquement quand on joint une image (partie VLM de l'étape 1).
 * Sans IA : on devine le sujet de l'image à partir de son nom de fichier et de sa nature
 * (document, graphique, photo, détectée par le serveur), puis on choisit un modèle de question
 * dans la langue voulue. L'utilisateur peut toujours la modifier avant d'envoyer.
 */

export type QLang = "fr" | "en" | "ar" | "tn";
export type ImageHint = "exercise" | "chart" | "invoice" | "sign" | "document" | "graphic" | "photo";
type Kind = "document" | "graphic" | "photo";

export const QLANGS: { key: QLang; label: string; title: string }[] = [
  { key: "fr", label: "FR", title: "Français" },
  { key: "en", label: "EN", title: "Anglais" },
  { key: "ar", label: "AR", title: "Arabe" },
  { key: "tn", label: "TN", title: "Derja tunisienne" },
];

export const HINT_LABELS: Record<ImageHint, string> = {
  exercise: "cet exercice", chart: "ce graphique", invoice: "cette facture", sign: "ce panneau",
  document: "ce document", graphic: "ce schéma ou cette capture", photo: "cette photo",
};

/** Deux idées de question par sujet et par langue (la 1re est proposée d'abord). */
export const TEMPLATES: Record<ImageHint, Record<QLang, [string, string]>> = {
  exercise: {
    fr: ["Résous cette équation et explique chaque étape du calcul", "Calcule le discriminant puis les solutions de cette équation"],
    en: ["Solve this equation and explain each step of the calculation", "Compute the discriminant and the solutions of this equation"],
    ar: ["حل هذه المعادلة واشرح كل خطوة من الحساب", "احسب المميز ثم حلول هذه المعادلة"],
    tn: ["7ell l'équation hedhi w fasserli kol étape mta3 el calcul", "a7seb el discriminant w les solutions mta3 l'équation hedhi"],
  },
  chart: {
    fr: ["Écris le code Python qui reproduit ce graphique", "Lis ce graphique et donne la valeur de chaque barre"],
    en: ["Write the Python code that reproduces this chart", "Describe this chart: which values go up and which go down?"],
    ar: ["اكتب كود بايثون يعيد رسم هذا المخطط", "صف هذا الرسم البياني: ما القيم التي ترتفع وما التي تنخفض؟"],
    tn: ["ekteb code python y3awed yorsem el graphique hedha", "wassefli el graphique hedha: chnowa yatla3 w chnowa yahbet ?"],
  },
  invoice: {
    fr: ["Quel est le montant total TTC de cette facture ?", "Extrais les lignes de cette facture dans un tableau"],
    en: ["What is the total amount including tax on this invoice?", "Extract the lines of this invoice into a table"],
    ar: ["ما هو المبلغ الإجمالي في هذه الفاتورة؟", "استخرج بنود هذه الفاتورة في جدول"],
    tn: ["9addech el total TTC fi el facture hedhi ?", "7ottli les lignes mta3 el facture hedhi fi tableau"],
  },
  sign: {
    fr: ["Que dit le texte écrit sur ce panneau ?", "Lis ce panneau et donne-moi les villes indiquées"],
    en: ["What does the text on this sign say?", "Read this sign and list the cities it shows"],
    ar: ["ماذا مكتوب على هذه اللافتة؟", "اقرأ هذه اللافتة واذكر المدن المكتوبة عليها"],
    tn: ["chnowa mektoub fi el panneau hedha ?", "chnowa les villes mektouba 3al panneau hedha ?"],
  },
  document: {
    fr: ["Lis ce document et extrais les informations importantes", "Résume ce document en quelques points clés"],
    en: ["Read this document and extract the key information", "Summarize this document in a few key points"],
    ar: ["اقرأ هذه الوثيقة واستخرج أهم المعلومات", "لخص هذه الوثيقة في بعض النقاط الأساسية"],
    tn: ["a9ra el document hedha w a3tini el ma3loumet el mohemma", "lakhasli el document hedha fi chwaya points"],
  },
  graphic: {
    fr: ["Explique ce que montre cette image : schéma, capture ou graphique", "Décris les éléments de ce schéma et leurs liens"],
    en: ["Explain what this image shows: diagram, screenshot or chart", "Describe the elements of this diagram and how they connect"],
    ar: ["اشرح ما تعرضه هذه الصورة: مخطط أو لقطة شاشة أو رسم بياني", "صف عناصر هذا المخطط والعلاقات بينها"],
    tn: ["fasserli chnowa ywarri el capture hedhi", "wassefli les éléments mta3 el schéma hedha w kifech mrabtin"],
  },
  photo: {
    fr: ["Décris cette photo en détail", "Quels objets et quels textes vois-tu sur cette photo ?"],
    en: ["Describe this photo in detail", "Which objects and texts can you see in this photo?"],
    ar: ["صف هذه الصورة بالتفصيل", "ما هي الأشياء والنصوص التي تراها في هذه الصورة؟"],
    tn: ["wassefli taswira hethi bel tafsil", "chnowa el 7wayej w el ktiba elli tchoufhom fi taswira hethi ?"],
  },
};

const NAME_HINTS: [RegExp, ImageHint][] = [
  [/factur|invoice|receipt|re[cç]u|ticket|bill/i, "invoice"],
  [/exerc|exam|devoir|equation|[ée]quation|math|bac|homework/i, "exercise"],
  [/graph|chart|courbe|plot|diagram|histo|stat|vente|sales/i, "chart"],
  [/panneau|sign|road|route|plaque/i, "sign"],
];

/** Sujet probable de l'image : nom du fichier d'abord, sinon sa nature détectée. */
export function imageHint(fileName: string, kind: Kind): ImageHint {
  const hit = NAME_HINTS.find(([re]) => re.test(fileName));
  if (hit) return hit[1];
  return kind;
}

export function autoPrompt(hint: ImageHint, lang: QLang, variant = 0): string {
  const pair = TEMPLATES[hint][lang];
  return pair[((variant % pair.length) + pair.length) % pair.length];
}

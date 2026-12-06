import { useEffect } from "react";
import { Link } from "react-router-dom";
import { BookOpen, X } from "lucide-react";
import { useApp } from "../context";
import { Callout } from "./ui";

const GLOSSARY: { term: string; def: string }[] = [
  { term: "Modèle d'IA", def: "Un « cerveau » comme GPT-5, Gemini, Llama ou Grok, qui répond à vos requêtes. Certains sont très puissants mais consomment beaucoup ; d'autres sont plus légers." },
  { term: "Référence A", def: "Ce que font beaucoup d'entreprises aujourd'hui : tout envoyer vers un modèle haut de gamme, GPT-5 en mode de raisonnement maximal. C'est le point de comparaison principal." },
  { term: "Référence B", def: "Le meilleur modèle du marché pour la tâche détectée. Le battre en sobriété montre que l'économie ne vient pas seulement d'un mauvais choix par défaut." },
  { term: "Benchmark", def: "Un examen standard qui note les modèles sur une tâche : LiveCodeBench pour le code, AIME pour les maths, GPQA pour les sciences…" },
  { term: "Niveau de qualité exigé", def: "Le modèle recommandé doit obtenir au moins 80, 90 ou 97 % du score du meilleur modèle sur le benchmark de la tâche." },
  { term: "Impact relatif", def: "L'énergie, le CO₂ et l'eau d'un modèle, rapportés à ceux de la référence A. 10 % signifie dix fois moins d'impact." },
  { term: "Frontière de Pareto", def: "Les modèles qu'aucun autre ne bat à la fois en qualité et en sobriété. Le bon choix se trouve toujours sur cette ligne." },
  { term: "Délai P95", def: "Le temps sous lequel arrivent 95 % des réponses. On l'utilise pour garantir que le modèle reste rapide, même dans les cas lents." },
  { term: "Confiance du classifieur", def: "À quel point EcoPilot est sûr du type de tâche détecté. Sous 50 %, une règle de prudence choisit un modèle bon sur toutes les tâches possibles." },
  { term: "Derja / arabizi", def: "Le dialecte tunisien, écrit en lettres arabes ou latines avec des chiffres (3 = ع, 7 = ح, 9 = ق)." },
  { term: "Région cloud", def: "Le lieu (ville, pays) du centre de données où tourne le modèle. Chez Azure OpenAI, AWS Bedrock ou Google Vertex AI, c'est le client qui la choisit." },
  { term: "Intensité carbone du réseau", def: "Le CO₂ émis pour produire 1 kWh d'électricité dans une région : quelques grammes en Suède ou en France, plus de 600 g en Pologne ou en Afrique du Sud." },
  { term: "Routage réseau / route de secours", def: "Comme un routeur télécom, EcoPilot choisit le chemin le moins coûteux de votre ville au modèle. La route de secours passe par un autre fournisseur, pour rester disponible en cas de panne." },
  { term: "Bandit contextuel", def: "Une forme simple d'apprentissage par renforcement, prévue pour la version déployée : elle ajustera le routage avec les délais et pannes mesurés et vos avis, sans sortir des modèles admissibles." },
  { term: "PUE, WUE, CIF", def: "Indicateurs des centres de données : efficacité énergétique (PUE), eau consommée par kWh (WUE), CO₂ émis par kWh d'électricité (CIF)." },
];

export default function HelpDrawer() {
  const { helpOpen, setHelpOpen } = useApp();
  useEffect(() => {
    if (!helpOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setHelpOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [helpOpen, setHelpOpen]);
  if (!helpOpen) return null;
  return (
    <>
      <div className="drawer-backdrop" onClick={() => setHelpOpen(false)} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Aide et glossaire">
        <div className="drawer-head">
          <h2 className="row" style={{ gap: 8 }}><BookOpen size={18} aria-hidden /> Aide & glossaire</h2>
          <button className="btn btn-ghost icon-btn" onClick={() => setHelpOpen(false)} aria-label="Fermer l'aide"><X size={16} /></button>
        </div>
        <div className="drawer-body">
          <Callout tone="info">
            <b>Démarrage rapide :</b> ouvrez l'<Link to="/assistant" onClick={() => setHelpOpen(false)}>Assistant</Link>, écrivez une
            requête (ou cliquez sur un exemple), puis lisez la recommandation. Les réglages sont facultatifs.
          </Callout>
          <dl className="glossary">
            {GLOSSARY.map((g) => (
              <div key={g.term}>
                <dt>{g.term}</dt>
                <dd>{g.def}</dd>
              </div>
            ))}
          </dl>
          <p className="small subtle">
            Données : dataset environnemental MindShift 3.0 (dernier instantané). Formules : Jegham et al., 2025.
          </p>
        </div>
      </aside>
    </>
  );
}

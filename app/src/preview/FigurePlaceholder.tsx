import type { Figure } from "@mathbff/content";

type FigurePlaceholderProps = { figure: Figure };

export default function FigurePlaceholder({ figure }: FigurePlaceholderProps) {
  return (
    <figure
      className="figure-placeholder"
      role="figure"
      aria-labelledby="figure-placeholder-title"
      aria-describedby={`figure-placeholder-description${figure.caption ? " figure-placeholder-caption" : ""}`}
    >
      <span className="figure-placeholder-mark" aria-hidden="true">
        ◇
      </span>
      <p className="figure-placeholder-title" id="figure-placeholder-title">
        Aperçu de figure indisponible
      </p>
      <p className="figure-alt" id="figure-placeholder-description">
        <strong>Description de la figure :</strong> {figure.alt}
      </p>
      {figure.caption && (
        <figcaption id="figure-placeholder-caption">{figure.caption}</figcaption>
      )}
    </figure>
  );
}

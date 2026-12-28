import type { BackupFolderProbe } from "@mathbff/domain";

import BackupFolderProbePanel from "./BackupFolderProbePanel";
import type { Figure } from "@mathbff/content";
import FigureRenderer from "./preview/FigureRenderer";
import RichText from "./preview/RichText";

interface AppProps {
  backupFolderProbe: BackupFolderProbe;
}

const thalesFigure = {
  boundingBox: [-1, 8, 11, -1],
  keepAspectRatio: true,
  axes: false,
  alt: "Triangle ABC ; D sur [AB], E sur [AC], (DE) est parallèle à (BC).",
  elements: [
    { id: "A", kind: "point", at: [5, 7], label: "A" },
    { id: "B", kind: "point", at: [0, 0], label: "B" },
    { id: "C", kind: "point", at: [10, 0], label: "C" },
    { id: "AB", kind: "segment", points: ["A", "B"] },
    { id: "AC", kind: "segment", points: ["A", "C"] },
    { id: "BC", kind: "segment", points: ["B", "C"] },
    { id: "D", kind: "pointOn", on: "AB", ratio: 0.6, label: "D" },
    { id: "E", kind: "pointOn", on: "AC", ratio: 0.6, label: "E" },
    { id: "DE", kind: "segment", points: ["D", "E"] },
  ],
} satisfies Figure;

export default function App({ backupFolderProbe }: AppProps) {
  return (
    <main className="spike-screen">
      <h1>Atelier de contenus</h1>
      <p>Préparation des outils locaux de MathBFF.</p>
      <section className="spike-example" aria-labelledby="thales-heading">
        <h2 id="thales-heading">Théorème de Thalès</h2>
        <div className="spike-equation">
          <RichText value={String.raw`$$\frac{AD}{AB} = \frac{AE}{AC}$$`} />
        </div>
        <FigureRenderer figure={thalesFigure} />
        <BackupFolderProbePanel backupFolderProbe={backupFolderProbe} />
      </section>
    </main>
  );
}

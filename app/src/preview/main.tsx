import { createRoot } from "react-dom/client";
import { InMemoryContentRepository } from "@mathbff/content/content-repository";
import type { RandomSource } from "@mathbff/domain";
import loadResult from "virtual:mathbff-content-preview";
import AuthorPreview from "./AuthorPreview";
import "./preview.css";
import "katex/dist/katex.min.css";

const container = document.getElementById("root");
const randomSource: RandomSource = () => Math.random();
const repository = loadResult.valid
  ? new InMemoryContentRepository(loadResult.content)
  : null;

if (container) {
  createRoot(container).render(
    <AuthorPreview
      loadResult={loadResult}
      repository={repository}
      randomSource={randomSource}
    />,
  );
}

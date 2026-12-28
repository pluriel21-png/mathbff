import { render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import App from "./App";

let boardSizeStyle: HTMLStyleElement;

beforeAll(() => {
  boardSizeStyle = document.createElement("style");
  boardSizeStyle.textContent = ".figure-board { width: 600px; height: 320px; }";
  document.head.append(boardSizeStyle);
});

afterAll(() => boardSizeStyle.remove());

describe("distribution spike screen", () => {
  it("keeps the existing French shell and renders a KaTeX equation and JSXGraph figure", async () => {
    render(<App />);

    expect(screen.getByRole("main")).toBeDefined();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Atelier de contenus",
      }),
    ).toBeDefined();
    expect(screen.getByText("Préparation des outils locaux de MathBFF.")).toBeDefined();
    expect(document.querySelectorAll("main p")).toHaveLength(1);

    expect(screen.getByRole("heading", { name: "Théorème de Thalès" })).toBeDefined();
    expect(screen.getByRole("figure", {
      name: "Triangle ABC ; D sur [AB], E sur [AC], (DE) est parallèle à (BC).",
    })).toBeDefined();

    await waitFor(() => {
      expect(document.querySelector(".katex")).not.toBeNull();
      expect(document.querySelector(".figure-board svg")).not.toBeNull();
      expect(document.querySelector(".katex-mathml annotation")?.textContent)
        .toBe("\\frac{AD}{AB} = \\frac{AE}{AC}");
    });
  });
});

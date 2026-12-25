import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "./App";

describe("local CMS app shell", () => {
  it("renders a main landmark and its page heading", () => {
    render(<App />);

    expect(screen.getByRole("main")).toBeDefined();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Atelier de contenus",
      }),
    ).toBeDefined();
  });
});

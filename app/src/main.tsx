import { createRoot } from "react-dom/client";
import App from "./App";
import "./app.css";
import "katex/dist/katex.min.css";

const container = document.getElementById("root");

if (container) {
  createRoot(container).render(<App />);
}

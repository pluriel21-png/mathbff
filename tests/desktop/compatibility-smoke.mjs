import JXG from "jsxgraph";
import katex from "katex";
import "katex/dist/katex.min.css";
import "../../node_modules/jsxgraph/distrib/jsxgraph.css";
import "./compatibility-smoke.css";

const smoke = window.__mathBffDesktopSmoke;
const host = document.createElement("section");
const equation = document.createElement("div");
const boardHost = document.createElement("div");

host.id = "mathbff-compatibility-smoke";
equation.id = "mathbff-katex-smoke";
boardHost.id = "mathbff-jsxgraph-smoke";
boardHost.className = "jxgbox";
host.append(equation, boardHost);
document.body.append(host);

katex.render("\\frac{1}{2}", equation, { trust: false });

const board = JXG.JSXGraph.initBoard(boardHost.id, {
  boundingbox: [-1, 1, 1, -1],
  axis: true,
  showCopyright: false,
  showNavigation: false,
});
board.create("point", [0, 0], { name: "A" });

smoke.compatibility = {
  katexRendered: equation.querySelector(".katex") !== null,
  jsxgraphRendered:
    board.objectsList.length > 0 && boardHost.querySelector("svg") !== null,
};

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import JXG from "jsxgraph";
import { evaluateExpression, validateExpression } from "@mathbff/domain";
import type { Figure, FigureElement } from "@mathbff/content";
import "../../../node_modules/jsxgraph/distrib/jsxgraph.css";

type FigureRendererProps = { figure: Figure };
type Direction = "left" | "right" | "up" | "down";
type SliderControl = Extract<FigureElement, { kind: "slider" }>;
type DraggablePoint = Extract<FigureElement, { kind: "point" | "pointOn" }>;
type ColorTheme = {
  ink: string;
  green: string;
  terracotta: string;
  terracottaLight: string;
  muted: string;
};

const textOptions = {
  display: "internal",
  parse: false,
  useMathJax: false,
  useASCIIMathML: false,
  fixed: true,
  highlight: false,
} satisfies JXG.TextAttributes;

const pointOptions = {
  size: 3.5,
  withLabel: false,
  highlight: false,
  showInfobox: false,
  tabindex: -1,
} as JXG.PointAttributes;

const numberFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
const geometryMarkSize = 18;

function screenLength(board: JXG.Board, dx: number, dy: number): number {
  return Math.hypot(dx * board.unitX, dy * board.unitY);
}

function readTheme(element: HTMLElement): ColorTheme {
  const styles = window.getComputedStyle(element);
  const get = (property: string, fallback: string) =>
    styles.getPropertyValue(property).trim() || fallback;

  return {
    ink: get("--ink", "#1f3a33"),
    green: get("--green", "#285247"),
    terracotta: get("--terracotta", "#a9492a"),
    terracottaLight: get("--terracotta-light", "#fbeee6"),
    muted: get("--muted", "#566a60"),
  };
}

function getSliders(figure: Figure): SliderControl[] {
  return figure.elements.filter(
    (element): element is SliderControl => element.kind === "slider",
  );
}

function getDraggablePoints(figure: Figure): DraggablePoint[] {
  return figure.elements.filter(
    (element): element is DraggablePoint =>
      (element.kind === "point" || element.kind === "pointOn") &&
      element.draggable === true,
  );
}

function getElementLabel(element: DraggablePoint): string {
  return element.label || element.id;
}

function initialSliderValues(sliders: readonly SliderControl[]): Record<string, number> {
  return Object.fromEntries(sliders.map((slider) => [slider.id, slider.value]));
}

function decimalPlaces(value: number): number {
  const [coefficient, exponentValue] = value.toString().toLowerCase().split("e");
  const fractionLength = coefficient?.split(".")[1]?.length ?? 0;
  return Math.max(0, fractionLength - Number(exponentValue ?? 0));
}

function normalizeSliderValue(value: number, slider: SliderControl): number {
  const precision = Math.min(
    15,
    Math.max(decimalPlaces(slider.min), decimalPlaces(slider.step)),
  );
  return Number(value.toFixed(precision));
}

function pointName(element: DraggablePoint): string {
  return getElementLabel(element);
}

function buildBoard(
  host: HTMLElement,
  figure: Figure,
  initialValues: Record<string, number>,
  onPointMoved: (element: DraggablePoint) => void,
  onSliderMoved: (id: string, value: number) => void,
): { board: JXG.Board; sliders: Map<string, JXG.Slider>; points: Map<string, JXG.Point> } {
  const theme = readTheme(host);
  const points = new Map<string, JXG.Point>();
  const lines = new Map<string, JXG.Line>();
  const sliders = new Map<string, JXG.Slider>();
  const [xmin, ymax, xmax, ymin] = figure.boundingBox;
  const xSpan = xmax - xmin;
  const ySpan = ymax - ymin;
  const boardOptions = {
    boundingbox: figure.boundingBox,
    keepAspectRatio: figure.keepAspectRatio,
    axis: figure.axes,
    showInfobox: false,
    renderer: "svg",
    showCopyright: false,
    showNavigation: false,
    pan: { enabled: false },
    zoom: false,
    keyboard: { enabled: true, dx: 10, dy: 10, panShift: false, panCtrl: false },
    sketches: [
      {
        strokeColor: theme.terracotta,
        highlightStrokeColor: theme.terracotta,
        highlight: false,
      },
      {
        strokeColor: theme.terracotta,
        highlightStrokeColor: theme.terracotta,
        highlight: false,
      },
    ],
    infobox: {
      ...textOptions,
      strokeColor: theme.muted,
      highlightStrokeColor: theme.muted,
      fillColor: theme.muted,
      highlightFillColor: theme.muted,
      color: theme.muted,
    },
    text: {
      ...textOptions,
      useKatex: false,
    },
  } as Partial<JXG.BoardAttributes> & {
    keyboard: { enabled: boolean; dx: number; dy: number; panShift: boolean; panCtrl: boolean };
    sketches: [Partial<JXG.CurveAttributes>, Partial<JXG.CurveAttributes>];
    infobox: Partial<JXG.InfoboxOptions> & Partial<JXG.TextAttributes>;
  };
  const board = JXG.JSXGraph.initBoard(host, boardOptions);

  const createText = (
    x: number | (() => number),
    y: number | (() => number),
    value: string,
    attributes: Partial<JXG.TextAttributes> = {},
  ) =>
    board.create<JXG.Text>("text", [x, y, value], {
      ...textOptions,
      fontSize: 13,
      strokeColor: theme.ink,
      highlightStrokeColor: theme.ink,
      fillColor: theme.ink,
      highlightFillColor: theme.ink,
      color: theme.ink,
      ...attributes,
    });

  const drawCurve = (
    x: (t: number) => number,
    y: (t: number) => number,
    attributes: Record<string, unknown>,
  ) =>
    board.create<JXG.Curve>(
      "curve",
      [x, y, 0, 1],
      { fixed: true, highlight: false, ...attributes },
    );

  const drawDashed = (dashed: boolean | undefined) => (dashed ? { dash: 2 } : {});
  const dotColor = theme.terracotta;
  const lineStyle = {
    fixed: true,
    strokeColor: theme.green,
    highlightStrokeColor: theme.green,
    fillColor: "none",
    highlightFillColor: "none",
    strokeWidth: 2,
    highlight: false,
  };

  board.suspendUpdate();
  try {
    try {
      for (const element of figure.elements) {
      switch (element.kind) {
        case "point": {
          const point = board.create("point", element.at, {
            ...pointOptions,
            fixed: element.draggable !== true,
            strokeColor: dotColor,
            highlightStrokeColor: dotColor,
            fillColor: dotColor,
            highlightFillColor: dotColor,
            tabindex: -1,
          } as JXG.PointAttributes);
          points.set(element.id, point);
          if (element.label) {
            createText(
              () => point.X() + xSpan * 0.02,
              () => point.Y() + ySpan * 0.025,
              element.label,
              { fontSize: 15, strokeColor: theme.ink, color: theme.ink },
            );
          }
          break;
        }
        case "pointOn": {
          const parent = lines.get(element.on);
          if (!parent) throw new Error(`Point ${element.id} references a missing line.`);
          const x = parent.point1.X() +
            (parent.point2.X() - parent.point1.X()) * element.ratio;
          const y = parent.point1.Y() +
            (parent.point2.Y() - parent.point1.Y()) * element.ratio;
          const attributes = {
            ...pointOptions,
            fixed: element.draggable !== true,
            strokeColor: dotColor,
            highlightStrokeColor: dotColor,
            fillColor: dotColor,
            highlightFillColor: dotColor,
            tabindex: -1,
          } as JXG.PointAttributes;
          const point = board.create<JXG.Point>(
            "glider",
            [x, y, parent],
            attributes as unknown as Record<string, unknown>,
          );
          points.set(element.id, point);
          if (element.label) {
            createText(
              () => point.X() + xSpan * 0.02,
              () => point.Y() + ySpan * 0.025,
              element.label,
              { fontSize: 15, strokeColor: theme.ink, color: theme.ink },
            );
          }
          break;
        }
        case "segment":
        case "line": {
          const [firstId, secondId] = element.points;
          const first = points.get(firstId);
          const second = points.get(secondId);
          if (!first || !second) throw new Error(`Line ${element.id} references a missing point.`);
          const line = board.create<JXG.Line>(
            element.kind,
            [first, second],
            { ...lineStyle, ...drawDashed(element.dashed) },
          );
          lines.set(element.id, line);
          break;
        }
        case "circle": {
          const center = points.get(element.center);
          if (!center) throw new Error(`Circle ${element.id} references a missing point.`);
          const radius = element.radius;
          const through = element.through ? points.get(element.through) : undefined;
          if (element.through && !through) {
            throw new Error(`Circle ${element.id} references a missing point.`);
          }
          board.create<JXG.Circle>(
            "circle",
            radius === undefined ? [center, through!] : [center, radius],
            {
              ...lineStyle,
              ...drawDashed(element.dashed),
              fillOpacity: 0,
              withLabel: false,
            },
          );
          break;
        }
        case "polygon": {
          const vertices = element.points.map((id) => points.get(id));
          if (vertices.some((point) => point === undefined)) {
            throw new Error(`Polygon ${element.id} references a missing point.`);
          }
          board.create<JXG.Polygon>("polygon", vertices, {
            ...lineStyle,
            fillColor: theme.terracottaLight,
            highlightFillColor: theme.terracottaLight,
            fillOpacity: element.filled === true ? 0.48 : 0,
            hasInnerPoints: false,
            borders: { ...lineStyle },
          });
          break;
        }
        case "angle": {
          const [firstId, vertexId, lastId] = element.points;
          const first = points.get(firstId);
          const vertex = points.get(vertexId);
          const last = points.get(lastId);
          if (!first || !vertex || !last) {
            throw new Error(`Angle ${element.id} references a missing point.`);
          }
          const start = () => Math.atan2(
            (first.Y() - vertex.Y()) * board.unitY,
            (first.X() - vertex.X()) * board.unitX,
          );
          const sweep = () => {
            const end = Math.atan2(
              (last.Y() - vertex.Y()) * board.unitY,
              (last.X() - vertex.X()) * board.unitX,
            );
            return (end - start() + 2 * Math.PI) % (2 * Math.PI);
          };
          const arcCount = element.marks ?? 1;
          for (let index = 0; index < arcCount; index += 1) {
            const radius = geometryMarkSize + 2 + index * 5;
            const radiusX = () => radius / board.unitX;
            const radiusY = () => radius / board.unitY;
            drawCurve(
              (t) => vertex.X() + radiusX() * Math.cos(start() + sweep() * t),
              (t) => vertex.Y() + radiusY() * Math.sin(start() + sweep() * t),
              {
                strokeColor: theme.terracotta,
                highlightStrokeColor: theme.terracotta,
                strokeWidth: 3,
              },
            );
          }
          if (element.label) {
            const middle = () => start() + sweep() / 2;
            const labelRadiusX = () => 30 / board.unitX;
            const labelRadiusY = () => 30 / board.unitY;
            createText(
              () => vertex.X() + labelRadiusX() * Math.cos(middle()),
              () => vertex.Y() + labelRadiusY() * Math.sin(middle()),
              element.label,
              { fontSize: 13, strokeColor: theme.terracotta, color: theme.terracotta },
            );
          }
          break;
        }
        case "rightAngle": {
          const [firstId, vertexId, lastId] = element.points;
          const first = points.get(firstId);
          const vertex = points.get(vertexId);
          const last = points.get(lastId);
          if (!first || !vertex || !last) {
            throw new Error(`Right angle ${element.id} references a missing point.`);
          }
          const firstDirection = () => {
            const dx = first.X() - vertex.X();
            const dy = first.Y() - vertex.Y();
            const length = Math.hypot(dx, dy) || 1;
            return [dx / length, dy / length] as const;
          };
          const lastDirection = () => {
            const dx = last.X() - vertex.X();
            const dy = last.Y() - vertex.Y();
            const length = Math.hypot(dx, dy) || 1;
            return [dx / length, dy / length] as const;
          };
          const sidePixels = () => Math.min(
            geometryMarkSize,
            screenLength(board, first.X() - vertex.X(), first.Y() - vertex.Y()) / 3,
            screenLength(board, last.X() - vertex.X(), last.Y() - vertex.Y()) / 3,
          );
          const firstSide = () =>
            sidePixels() / screenLength(board, firstDirection()[0], firstDirection()[1]);
          const lastSide = () =>
            sidePixels() / screenLength(board, lastDirection()[0], lastDirection()[1]);
          const corners = [
            [
              () => vertex.X() + firstDirection()[0] * firstSide(),
              () => vertex.Y() + firstDirection()[1] * firstSide(),
            ],
            [
              () => vertex.X() + firstDirection()[0] * firstSide() +
                lastDirection()[0] * lastSide(),
              () => vertex.Y() + firstDirection()[1] * firstSide() +
                lastDirection()[1] * lastSide(),
            ],
            [
              () => vertex.X() + lastDirection()[0] * lastSide(),
              () => vertex.Y() + lastDirection()[1] * lastSide(),
            ],
          ] as const;
          const startPoint = [
            () => corners[0][0](),
            () => corners[0][1](),
          ] as const;
          const middlePoint = [
            () => corners[1][0](),
            () => corners[1][1](),
          ] as const;
          const endPoint = [
            () => corners[2][0](),
            () => corners[2][1](),
          ] as const;
          const segments = [[startPoint, middlePoint], [middlePoint, endPoint]] as const;
          for (const [from, to] of segments) {
            drawCurve(
              (t) => from[0]() + (to[0]() - from[0]()) * t,
              (t) => from[1]() + (to[1]() - from[1]()) * t,
              {
                strokeColor: theme.terracotta,
                highlightStrokeColor: theme.terracotta,
                strokeWidth: 2.2,
              },
            );
          }
          break;
        }
        case "parallelMarks": {
          break;
        }
        case "lengthLabel": {
          const [firstId, secondId] = element.points;
          const first = points.get(firstId);
          const second = points.get(secondId);
          if (!first || !second) {
            throw new Error(`Length label ${element.id} references a missing point.`);
          }
          const dx = () => second.X() - first.X();
          const dy = () => second.Y() - first.Y();
          const length = () => Math.hypot(dx(), dy()) || 1;
          const offsetX = () => -dy() / length() * ySpan * 0.018;
          createText(
            () => (first.X() + second.X()) / 2 + offsetX(),
            () => (first.Y() + second.Y()) / 2 + dx() / length() * ySpan * 0.018,
            element.text,
            {
              fontSize: 13,
              strokeColor: theme.ink,
              color: theme.ink,
              anchorX: offsetX() < 0 ? "right" : "left",
            },
          );
          break;
        }
        case "functionGraph": {
          const allowedSliders = [...sliders.keys()];
          validateExpression(element.expr, ["x", ...allowedSliders]);
          const evaluator = (x: number) => {
            const variables = Object.assign(Object.create(null) as Record<string, number>, { x });
            for (const [id, slider] of sliders) variables[id] = slider.Value();
            try {
              return evaluateExpression(element.expr, variables);
            } catch {
              return Number.NaN;
            }
          };
          const domainStart = () => element.domain?.[0] ?? board.getBoundingBox()[0];
          const domainEnd = () => element.domain?.[1] ?? board.getBoundingBox()[2];
          const graph = board.create<JXG.Curve>(
            "curve",
            [(parameter: number) => parameter, evaluator, domainStart, domainEnd],
            {
              fixed: true,
              strokeColor: theme.green,
              highlightStrokeColor: theme.green,
              fillColor: "none",
              highlightFillColor: "none",
              strokeWidth: 2.4,
              highlight: false,
              ...drawDashed(element.dashed),
            },
          );
          for (const slider of sliders.values()) graph.addParents([slider]);
          if (element.label) {
            const x = () => (domainStart() + domainEnd()) / 2;
            createText(
              x,
              () => evaluator(x()) + ySpan * 0.025,
              element.label,
              { fontSize: 14, strokeColor: theme.green, color: theme.green },
            );
          }
          break;
        }
        case "slider": {
          const trackLength = xSpan * 0.2;
          const minimumTrackLength = xSpan * 0.01;
          const trackEnd = Math.max(
            Math.min(element.at[0] + trackLength, xmax),
            element.at[0] + minimumTrackLength,
          );
          const slider = board.create<JXG.Slider>(
            "slider",
            [
              element.at,
              [trackEnd, element.at[1]],
              [element.min, initialValues[element.id] ?? element.value, element.max],
            ],
            {
              name: "",
              withLabel: false,
              withTicks: false,
              snapWidth: element.step,
              baseline: {
                strokeColor: theme.muted,
                highlightStrokeColor: theme.muted,
                strokeWidth: 2,
              },
              highline: {
                strokeColor: theme.terracotta,
                highlightStrokeColor: theme.terracotta,
                strokeWidth: 3,
              },
              fillColor: theme.terracotta,
              highlightFillColor: theme.terracotta,
              strokeColor: theme.terracotta,
              highlightStrokeColor: theme.terracotta,
              point1: {
                ...pointOptions,
                fillColor: theme.terracotta,
                highlightFillColor: theme.terracotta,
                strokeColor: theme.terracotta,
                highlightStrokeColor: theme.terracotta,
              },
              point2: {
                ...pointOptions,
                fillColor: theme.terracotta,
                highlightFillColor: theme.terracotta,
                strokeColor: theme.terracotta,
                highlightStrokeColor: theme.terracotta,
              },
              showInfobox: false,
              highlight: false,
            },
          );
          sliders.set(element.id, slider);
          const reportValue = () =>
            onSliderMoved(element.id, normalizeSliderValue(slider.Value(), element));
          slider.on("drag", reportValue);
          slider.on("up", reportValue);
          createText(
            element.at[0],
            element.at[1] + ySpan * 0.045,
            element.label,
            { fontSize: 13, strokeColor: theme.ink, color: theme.ink },
          );
          break;
        }
        case "text":
          createText(element.at[0], element.at[1], element.text);
          break;
      }
      }

      for (const element of getDraggablePoints(figure)) {
        const point = points.get(element.id);
        if (point) {
          point.on("drag", () => onPointMoved(element));
          point.on("keydrag", () => onPointMoved(element));
        }
      }
    } finally {
      board.unsuspendUpdate();
    }
  } catch (error) {
    try {
      JXG.JSXGraph.freeBoard(board);
    } finally {
      host.replaceChildren();
    }
    throw error;
  }

  return { board, sliders, points };
}

export default function FigureRenderer({ figure }: FigureRendererProps) {
  const boardHost = useRef<HTMLDivElement>(null);
  const boardRef = useRef<JXG.Board | null>(null);
  const slidersRef = useRef<Map<string, JXG.Slider>>(new Map());
  const pointsRef = useRef<Map<string, JXG.Point>>(new Map());
  const sliders = useMemo(() => getSliders(figure), [figure]);
  const draggablePoints = useMemo(() => getDraggablePoints(figure), [figure]);
  const [sliderValues, setSliderValues] = useState(() => initialSliderValues(sliders));
  const sliderValuesRef = useRef(sliderValues);
  const [error, setError] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");
  const generatedId = useId();

  useLayoutEffect(() => {
    const host = boardHost.current;
    if (!host) return;
    setError(false);
    let board: JXG.Board | null = null;
    try {
      const rendered = buildBoard(host, figure, sliderValuesRef.current, (element) => {
        setLiveMessage(pointPositionMessage(element, pointsRef.current.get(element.id)));
      }, (id, value) => {
        const nextValues = { ...sliderValuesRef.current, [id]: value };
        sliderValuesRef.current = nextValues;
        setSliderValues(nextValues);
      });
      board = rendered.board;
      boardRef.current = rendered.board;
      slidersRef.current = rendered.sliders;
      pointsRef.current = rendered.points;
      setSliderValues(
        Object.fromEntries(
          sliders.map((slider) => [slider.id, rendered.sliders.get(slider.id)?.Value() ?? slider.value]),
        ),
      );
    } catch {
      if (board) JXG.JSXGraph.freeBoard(board);
      boardRef.current = null;
      slidersRef.current.clear();
      pointsRef.current.clear();
      host.replaceChildren();
      setError(true);
    }

    return () => {
      if (board) JXG.JSXGraph.freeBoard(board);
      boardRef.current = null;
      slidersRef.current.clear();
      pointsRef.current.clear();
      host.replaceChildren();
    };
  }, [figure, sliders]);

  useEffect(() => {
    sliderValuesRef.current = sliderValues;
    for (const [id, value] of Object.entries(sliderValues)) {
      slidersRef.current.get(id)?.setValue(value);
    }
    boardRef.current?.update();
  }, [sliderValues]);

  function pointPositionMessage(element: DraggablePoint, point?: JXG.Point): string {
    if (!point) return `Le point ${pointName(element)} a été déplacé.`;
    return `Le point ${pointName(element)} est en ${numberFormat.format(point.X())} ; ${numberFormat.format(point.Y())}.`;
  }

  function movePoint(element: DraggablePoint, direction: Direction): void {
    const point = pointsRef.current.get(element.id);
    const board = boardRef.current;
    if (!point || !board) return;
    const dx = direction === "left"
      ? -10 / board.unitX
      : direction === "right" ? 10 / board.unitX : 0;
    const dy = direction === "up"
      ? 10 / board.unitY
      : direction === "down" ? -10 / board.unitY : 0;
    point.moveTo([point.X() + dx, point.Y() + dy], 0);
    board.update();
    setLiveMessage(pointPositionMessage(element, point));
  }

  function updateSlider(id: string, value: number): void {
    const nextValues = { ...sliderValuesRef.current, [id]: value };
    sliderValuesRef.current = nextValues;
    slidersRef.current.get(id)?.setValue(value);
    boardRef.current?.update();
    setSliderValues(nextValues);
  }

  return (
    <figure
      className="figure-renderer"
      role="figure"
      aria-label={figure.alt}
    >
      <div className="figure-board" ref={boardHost} aria-hidden="true" hidden={error} />
      {error && (
        <p className="figure-error" role="status" aria-live="polite">
          Cette figure ne peut pas être affichée. Vérifie les éléments et leurs références.
        </p>
      )}
      <p className="figure-description" aria-hidden="true">
        <strong>Description de la figure :</strong> {figure.alt}
      </p>
      {!error && sliders.length > 0 && (
        <fieldset className="figure-controls">
          <legend>Curseurs de la figure</legend>
          {sliders.map((slider) => (
            <label className="figure-slider-control" key={slider.id}>
              <span>
                {slider.label} · <output>{numberFormat.format(sliderValues[slider.id] ?? slider.value)}</output>
              </span>
              <input
                type="range"
                aria-label={slider.label}
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={sliderValues[slider.id] ?? slider.value}
                onChange={(event) => updateSlider(slider.id, Number(event.currentTarget.value))}
              />
            </label>
          ))}
        </fieldset>
      )}
      {!error && draggablePoints.length > 0 && (
        <fieldset className="figure-controls figure-point-controls">
          <legend>Déplacement des points</legend>
          <p>Déplace les points à la souris ou avec les flèches du clavier.</p>
          {draggablePoints.map((point) => (
            <div className="figure-point-control" role="group" aria-label={`Point ${pointName(point)}`} key={point.id}>
              <span>{pointName(point)}</span>
              <div className="figure-direction-buttons">
                {([
                  ["left", "←", "vers la gauche"],
                  ["up", "↑", "vers le haut"],
                  ["down", "↓", "vers le bas"],
                  ["right", "→", "vers la droite"],
                ] as const).map(([direction, symbol, frenchDirection]) => (
                  <button
                    className="figure-direction-button"
                    type="button"
                    aria-label={`Déplacer ${pointName(point)} ${frenchDirection}`}
                    key={direction}
                    onClick={() => movePoint(point, direction)}
                    onKeyDown={(event) => {
                      const keyDirections: Record<string, Direction> = {
                        ArrowLeft: "left",
                        ArrowRight: "right",
                        ArrowUp: "up",
                        ArrowDown: "down",
                      };
                      const keyDirection = keyDirections[event.key];
                      if (keyDirection) {
                        event.preventDefault();
                        movePoint(point, keyDirection);
                      }
                    }}
                  >
                    {symbol}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
      )}
      <p className="figure-live" role="status" aria-live="polite">
        {liveMessage}
      </p>
      {figure.caption && (
        <figcaption className="figure-caption" id={`${generatedId}-caption`}>
          {figure.caption}
        </figcaption>
      )}
    </figure>
  );
}

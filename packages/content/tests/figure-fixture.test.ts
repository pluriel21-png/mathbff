// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { evaluateExpression } from "@mathbff/domain";

type FixtureElement = {
  id: string;
  kind: string;
  at?: [number, number];
  points?: string[];
  segments?: string[];
  on?: string;
  ratio?: number;
  center?: string;
  through?: string;
  radius?: number;
  expr?: string;
  domain?: [number, number];
  min?: number;
  max?: number;
  text?: string;
};

type FigureFixture = {
  status: string;
  figure: {
    boundingBox: [number, number, number, number];
    elements: FixtureElement[];
  };
};

const fixture = JSON.parse(
  readFileSync(
    new URL("../fixtures/thales/exercises/3e-maths/thales-figure-all-kinds-draft.json", import.meta.url),
    "utf8",
  ),
) as FigureFixture;
const elements = fixture.figure.elements;

function element(id: string): FixtureElement {
  const found = elements.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Missing figure element ${id}.`);
  return found;
}

function point(id: string): [number, number] {
  const found = element(id);
  if (found.kind !== "point" || !found.at) throw new Error(`Missing point ${id}.`);
  return found.at;
}

function anglePointIds(id: string): [string, string, string] {
  const points = element(id).points;
  const [first, vertex, last] = points ?? [];
  if (points?.length !== 3 || first === undefined || vertex === undefined || last === undefined) {
    throw new Error(`Figure element ${id} must reference three points.`);
  }
  return [first, vertex, last];
}

function markedSegmentIds(id: string): [string, string] {
  const segments = element(id).segments;
  const [first, second] = segments ?? [];
  if (segments?.length !== 2 || first === undefined || second === undefined) {
    throw new Error(`Figure element ${id} must mark two segments.`);
  }
  return [first, second];
}

function segmentGeometry(id: string): { start: [number, number]; direction: [number, number] } {
  const segment = element(id);
  const [startId, endId] = segment.points ?? [];
  if (segment.kind !== "segment" || segment.points?.length !== 2 || startId === undefined || endId === undefined) {
    throw new Error(`Missing segment ${id}.`);
  }
  const start = point(startId);
  const end = point(endId);
  return { start, direction: [end[0] - start[0], end[1] - start[1]] };
}

function cross(left: [number, number], right: [number, number]): number {
  return left[0] * right[1] - left[1] * right[0];
}

function expectWithinBoundingBox(coordinates: [number, number]): void {
  const [xMin, yMax, xMax, yMin] = fixture.figure.boundingBox;
  expect(coordinates[0]).toBeGreaterThanOrEqual(xMin);
  expect(coordinates[0]).toBeLessThanOrEqual(xMax);
  expect(coordinates[1]).toBeGreaterThanOrEqual(yMin);
  expect(coordinates[1]).toBeLessThanOrEqual(yMax);
}

describe("all-kinds figure fixture geometry", () => {
  it("remains a draft and contains every declared figure kind", () => {
    expect(fixture.status).toBe("draft");
    expect(new Set(elements.map((element) => element.kind))).toEqual(new Set([
      "point", "pointOn", "segment", "line", "circle", "polygon", "angle",
      "rightAngle", "parallelMarks", "lengthLabel", "functionGraph", "slider", "text",
    ]));
  });

  it("marks an angle and a true right angle using non-collinear points", () => {
    expect(element("angle").points).toEqual(["N", "M", "L"]);
    expect(element("right-angle").points).toEqual(["C", "B", "A"]);

    const [first, vertex, last] = anglePointIds("right-angle");
    const firstRay: [number, number] = [point(first)[0] - point(vertex)[0], point(first)[1] - point(vertex)[1]];
    const lastRay: [number, number] = [point(last)[0] - point(vertex)[0], point(last)[1] - point(vertex)[1]];
    expect(cross(firstRay, lastRay)).not.toBe(0);
    expect(firstRay[0] * lastRay[0] + firstRay[1] * lastRay[1]).toBe(0);

    const [angleFirst, angleVertex, angleLast] = anglePointIds("angle");
    const angleFirstRay: [number, number] = [
      point(angleFirst)[0] - point(angleVertex)[0],
      point(angleFirst)[1] - point(angleVertex)[1],
    ];
    const angleLastRay: [number, number] = [
      point(angleLast)[0] - point(angleVertex)[0],
      point(angleLast)[1] - point(angleVertex)[1],
    ];
    expect(cross(angleFirstRay, angleLastRay)).not.toBe(0);
  });

  it("marks two distinct, parallel segments on different lines", () => {
    expect(element("parallel").segments).toEqual(["AB", "EF"]);
    const [firstId, secondId] = markedSegmentIds("parallel");
    const first = segmentGeometry(firstId);
    const second = segmentGeometry(secondId);
    const betweenLines: [number, number] = [
      second.start[0] - first.start[0],
      second.start[1] - first.start[1],
    ];
    expect(firstId).not.toBe(secondId);
    expect(cross(first.direction, second.direction)).toBe(0);
    expect(cross(first.direction, betweenLines)).not.toBe(0);
  });

  it("places its pointOn element on the referenced segment inside the bounding box", () => {
    const pointOn = element("D");
    expect(pointOn.kind).toBe("pointOn");
    expect(pointOn.on).toBe("AB");
    expect(pointOn.ratio).toBeGreaterThanOrEqual(0);
    expect(pointOn.ratio).toBeLessThanOrEqual(1);

    const segment = segmentGeometry(pointOn.on!);
    const position: [number, number] = [
      segment.start[0] + segment.direction[0] * pointOn.ratio!,
      segment.start[1] + segment.direction[1] * pointOn.ratio!,
    ];
    expect(position).toEqual([-8, -6]);
    expectWithinBoundingBox(position);
  });

  it("labels a two-unit segment as 2 cm", () => {
    const length = element("length");
    const segment = segmentGeometry("ST");
    const measuredLength = Math.hypot(segment.direction[0], segment.direction[1]);

    expect(length.text).toBe("2 cm");
    expect(length.points).toEqual(["S", "T"]);
    expect(segment.direction).toEqual([0, -2]);
    expect(measuredLength).toBe(2);
  });

  it("keeps the complete graph and slider range inside the bounding box", () => {
    const graph = element("graph");
    const slider = element("t");
    expect(graph.kind).toBe("functionGraph");
    expect(slider.kind).toBe("slider");
    expect(graph.expr).toBe("x + t");
    expect(graph.domain).toBeDefined();
    expect(slider.min).toBeDefined();
    expect(slider.max).toBeDefined();

    const [xMin, yMax, xMax, yMin] = fixture.figure.boundingBox;
    const [domainMin, domainMax] = graph.domain!;
    expect(domainMin).toBeGreaterThanOrEqual(xMin);
    expect(domainMax).toBeLessThanOrEqual(xMax);

    for (const x of [domainMin, domainMax]) {
      for (const t of [slider.min!, slider.max!]) {
        const y = evaluateExpression(graph.expr!, { x, t });
        expectWithinBoundingBox([x, y]);
      }
    }

    expect(yMin).toBeLessThan(yMax);
  });

  it("separates the geometry, graph, circles and slider into readable regions", () => {
    const graph = element("graph");
    const slider = element("t");
    const geometryMaxX = Math.max(...["A", "B", "C", "E", "F"].map((id) => point(id)[0]));
    const geometryMinX = Math.min(...["A", "B", "C", "E", "F"].map((id) => point(id)[0]));
    const [graphMinX, graphMaxX] = graph.domain!;
    const [, , xMax] = fixture.figure.boundingBox;
    const sliderTrackStart = slider.at!;
    const sliderTrackEndX =
      sliderTrackStart[0] + (xMax - fixture.figure.boundingBox[0]) * 0.2;
    const line = elements.find((candidate) => candidate.kind === "line")!;
    const lineStartX = point(line.points![0]!)[0];
    const lineEndX = point(line.points![1]!)[0];
    const circleThrough = element("circle-through");
    const circleRadius = element("circle-radius");
    const throughCenter = point(circleThrough.center!);
    const throughPoint = point(circleThrough.through!);
    const circleThroughRadius = Math.hypot(
      throughPoint[0] - throughCenter[0],
      throughPoint[1] - throughCenter[1],
    );
    const radiusCenter = point(circleRadius.center!);
    const throughMinX = throughCenter[0] - circleThroughRadius;
    const [radiusMinX, radiusMinY] = [
      radiusCenter[0] - circleRadius.radius!,
      radiusCenter[1] - circleRadius.radius!,
    ];
    const graphMinY = Math.min(
      ...[graphMinX, graphMaxX].flatMap((x) =>
        [slider.min!, slider.max!].map((t) => evaluateExpression(graph.expr!, { x, t })),
      ),
    );

    expect(geometryMaxX).toBeLessThan(graphMinX);
    expect(lineStartX).toBe(lineEndX);
    expect(lineStartX).toBeLessThan(geometryMinX);
    expect(lineStartX).toBeLessThan(graphMinX);
    expect(throughMinX).toBeGreaterThan(graphMaxX);
    expect(radiusMinX).toBeGreaterThan(graphMaxX);
    expect(radiusCenter[1] + circleRadius.radius!).toBeLessThan(throughCenter[1] - circleThroughRadius);
    expect(sliderTrackStart[0]).toBeGreaterThan(geometryMaxX);
    expect(sliderTrackStart[1]).toBeLessThan(
      Math.min(graphMinY, throughCenter[1] - circleThroughRadius, radiusMinY),
    );
    expect(sliderTrackEndX).toBe(15.5);
    expect(sliderTrackEndX).toBeLessThanOrEqual(xMax);
  });
});

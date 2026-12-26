import { useEffect, useRef } from "react";
import katex from "katex";

type RichTextProps = { value: string };

type RichTextPart =
  | { type: "text"; value: string }
  | { type: "math"; value: string; display: boolean }
  | { type: "bold"; children: RichTextPart[] }
  | { type: "italic"; children: RichTextPart[] };

type MathPart = Extract<RichTextPart, { type: "math" }>;

function readMath(value: string, start: number): { part: MathPart; end: number } | null {
  const delimiter = value.startsWith("$$", start) ? "$$" : "$";
  let cursor = start + delimiter.length;

  while (cursor < value.length) {
    if (value[cursor] === "\\" && value[cursor + 1] === "$") {
      cursor += 2;
      continue;
    }

    if (delimiter === "$$" && value.startsWith("$$", cursor)) {
      if (cursor === start + delimiter.length) return null;
      return {
        part: {
          type: "math",
          value: value.slice(start + delimiter.length, cursor),
          display: true,
        },
        end: cursor + delimiter.length,
      };
    }

    if (delimiter === "$" && value[cursor] === "$" && !value.startsWith("$$", cursor)) {
      if (cursor === start + delimiter.length) return null;
      return {
        part: {
          type: "math",
          value: value.slice(start + delimiter.length, cursor),
          display: false,
        },
        end: cursor + 1,
      };
    }

    cursor += value.startsWith("$$", cursor) ? 2 : 1;
  }

  return null;
}

function findClosingDelimiter(value: string, start: number, delimiter: string): number {
  let cursor = start;

  while (cursor < value.length) {
    if (value[cursor] === "\\" && value[cursor + 1] === "$") {
      cursor += 2;
      continue;
    }
    if (value[cursor] === "$") {
      const math = readMath(value, cursor);
      if (math) {
        cursor = math.end;
        continue;
      }
    }
    if (value.startsWith(delimiter, cursor)) return cursor;
    cursor += 1;
  }

  return -1;
}

function parseRichText(value: string): RichTextPart[] {
  const parts: RichTextPart[] = [];
  let text = "";
  let cursor = 0;

  const flushText = () => {
    if (!text) return;
    parts.push({ type: "text", value: text });
    text = "";
  };

  while (cursor < value.length) {
    if (value[cursor] === "\\" && value[cursor + 1] === "$") {
      flushText();
      parts.push({ type: "text", value: "$" });
      cursor += 2;
      continue;
    }

    if (value[cursor] === "$") {
      const math = readMath(value, cursor);
      if (math) {
        flushText();
        parts.push(math.part);
        cursor = math.end;
        continue;
      }
    }

    const delimiter = value.startsWith("**", cursor)
      ? "**"
      : value[cursor] === "*" ? "*" : null;
    if (delimiter) {
      const contentStart = cursor + delimiter.length;
      const closing = findClosingDelimiter(value, contentStart, delimiter);
      if (closing > contentStart) {
        flushText();
        parts.push({
          type: delimiter === "**" ? "bold" : "italic",
          children: parseRichText(value.slice(contentStart, closing)),
        });
        cursor = closing + delimiter.length;
        continue;
      }
    }

    text += value[cursor];
    cursor += 1;
  }

  flushText();
  return parts;
}

function MathExpression({ value, display }: { value: string; display: boolean }) {
  const elementRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;

    katex.render(value, element, {
      displayMode: display,
      throwOnError: false,
      trust: false,
    });

    return () => element.replaceChildren();
  }, [display, value]);

  return <span ref={elementRef} className={display ? "math-display" : undefined} />;
}

export default function RichText({ value }: RichTextProps) {
  return <>{renderParts(parseRichText(value))}</>;
}

function renderParts(parts: readonly RichTextPart[]) {
  return parts.map((part, index) => {
    if (part.type === "math") {
      return <MathExpression key={index} value={part.value} display={part.display} />;
    }
    if (part.type === "bold") return <strong key={index}>{renderParts(part.children)}</strong>;
    if (part.type === "italic") return <em key={index}>{renderParts(part.children)}</em>;
    return <span key={index}>{part.value}</span>;
  });
}

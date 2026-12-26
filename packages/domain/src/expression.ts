type Token =
  | { kind: "number"; value: number; position: number }
  | { kind: "identifier"; value: string; position: number }
  | { kind: "symbol"; value: "+" | "-" | "*" | "/" | "^" | "(" | ")"; position: number }
  | { kind: "end"; position: number };

type SymbolValue = "+" | "-" | "*" | "/" | "^" | "(" | ")";

type ExpressionNode =
  | { kind: "number"; value: number }
  | { kind: "variable"; name: string }
  | { kind: "unary"; operator: "+" | "-"; operand: ExpressionNode }
  | { kind: "binary"; operator: "+" | "-" | "*" | "/" | "^"; left: ExpressionNode; right: ExpressionNode }
  | { kind: "sqrt"; operand: ExpressionNode };

const variableNamePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

class ExpressionParser {
  private index = 0;
  private readonly tokens: Token[];
  private readonly source: string;

  constructor(source: string) {
    this.source = source;
    this.tokens = tokenize(source);
  }

  parse(): ExpressionNode {
    const expression = this.parseAddition();
    const token = this.peek();
    if (token.kind !== "end") {
      throw new Error(`Unexpected token "${token.value}" at position ${token.position}.`);
    }
    return expression;
  }

  private parseAddition(): ExpressionNode {
    let left = this.parseMultiplication();
    while (this.matchesSymbol("+") || this.matchesSymbol("-")) {
      const operator = this.consumeSymbol() as "+" | "-";
      left = { kind: "binary", operator, left, right: this.parseMultiplication() };
    }
    return left;
  }

  private parseMultiplication(): ExpressionNode {
    let left = this.parseUnary();
    while (this.matchesSymbol("*") || this.matchesSymbol("/")) {
      const operator = this.consumeSymbol() as "*" | "/";
      left = { kind: "binary", operator, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): ExpressionNode {
    if (this.matchesSymbol("+") || this.matchesSymbol("-")) {
      const operator = this.consumeSymbol() as "+" | "-";
      return { kind: "unary", operator, operand: this.parseUnary() };
    }
    return this.parsePower();
  }

  private parsePower(): ExpressionNode {
    const left = this.parsePrimary();
    if (this.matchesSymbol("^")) {
      this.consumeSymbol();
      return { kind: "binary", operator: "^", left, right: this.parseUnary() };
    }
    return left;
  }

  private parsePrimary(): ExpressionNode {
    const token = this.consume();
    if (token.kind === "number") {
      return { kind: "number", value: token.value };
    }
    if (token.kind === "identifier") {
      if (token.value !== "sqrt") {
        return { kind: "variable", name: token.value };
      }
      this.expectSymbol("(");
      const operand = this.parseAddition();
      this.expectSymbol(")");
      return { kind: "sqrt", operand };
    }
    if (token.kind === "symbol" && token.value === "(") {
      const expression = this.parseAddition();
      this.expectSymbol(")");
      return expression;
    }
    throw new Error(`Expected a number, variable, sqrt(), or parenthesized expression at position ${token.position}.`);
  }

  private expectSymbol(symbol: "(" | ")"): void {
    if (!this.matchesSymbol(symbol)) {
      throw new Error(`Expected "${symbol}" at position ${this.peek().position}.`);
    }
    this.consume();
  }

  private matchesSymbol(symbol: SymbolValue): boolean {
    const token = this.peek();
    return token.kind === "symbol" && token.value === symbol;
  }

  private consumeSymbol(): SymbolValue {
    const token = this.consume();
    if (token.kind !== "symbol") {
      throw new Error(`Expected an operator at position ${token.position}.`);
    }
    return token.value;
  }

  private peek(): Token {
    return this.tokens[this.index] ?? { kind: "end", position: this.source.length };
  }

  private consume(): Token {
    const token = this.peek();
    if (token.kind !== "end") {
      this.index += 1;
    }
    return token;
  }
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let position = 0;

  while (position < source.length) {
    const character = source[position]!;
    if (/\s/.test(character)) {
      position += 1;
      continue;
    }

    const start = position;
    if (/[0-9]/.test(character) || (character === "." && /[0-9]/.test(source[position + 1] ?? ""))) {
      while (/[0-9]/.test(source[position] ?? "")) {
        position += 1;
      }
      if (source[position] === ".") {
        position += 1;
        if (!/[0-9]/.test(source[position] ?? "")) {
          throw new Error(`Expected digits after decimal point at position ${position}.`);
        }
        while (/[0-9]/.test(source[position] ?? "")) {
          position += 1;
        }
      } else if (character === ".") {
        position = start + 1;
        while (/[0-9]/.test(source[position] ?? "")) {
          position += 1;
        }
      }
      const value = Number(source.slice(start, position));
      tokens.push({ kind: "number", value: finite(value, "Numeric literal"), position: start });
      continue;
    }

    if (/[A-Za-z_]/.test(character)) {
      position += 1;
      while (/[A-Za-z0-9_]/.test(source[position] ?? "")) {
        position += 1;
      }
      tokens.push({ kind: "identifier", value: source.slice(start, position), position: start });
      continue;
    }

    if ("+-*/^()".includes(character)) {
      position += 1;
      tokens.push({
        kind: "symbol",
        value: character as "+" | "-" | "*" | "/" | "^" | "(" | ")",
        position: start,
      });
      continue;
    }
    throw new Error(`Unexpected character "${character}" at position ${position}.`);
  }

  tokens.push({ kind: "end", position: source.length });
  return tokens;
}

function evaluate(node: ExpressionNode, variables: Readonly<Record<string, number>>): number {
  switch (node.kind) {
    case "number":
      return node.value;
    case "variable": {
      if (!Object.hasOwn(variables, node.name)) {
        throw new Error(`Variable "${node.name}" is not allowed; provide it in the variable allow-list.`);
      }
      return finite(variables[node.name]!, `Variable "${node.name}"`);
    }
    case "unary": {
      const value = evaluate(node.operand, variables);
      return finite(node.operator === "-" ? -value : value, "Unary operation");
    }
    case "sqrt": {
      const value = evaluate(node.operand, variables);
      if (value < 0) {
        throw new Error("Square root is undefined for a negative number.");
      }
      return finite(Math.sqrt(value), "Square root");
    }
    case "binary": {
      const left = evaluate(node.left, variables);
      const right = evaluate(node.right, variables);
      if (node.operator === "/" && right === 0) {
        throw new Error("Division by zero is not allowed.");
      }
      const result = {
        "+": () => left + right,
        "-": () => left - right,
        "*": () => left * right,
        "/": () => left / right,
        "^": () => left ** right,
      }[node.operator]();
      return finite(result, "Arithmetic operation");
    }
  }
}

function finite(value: number, operation: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`${operation} must produce a finite number.`);
  }
  return value;
}

function parseExpression(source: string): ExpressionNode {
  if (source.length > 1000) {
    throw new Error("Expression must be at most 1000 characters.");
  }
  if (source.trim() === "") {
    throw new Error("Expression must not be empty.");
  }
  return new ExpressionParser(source).parse();
}

function collectVariables(node: ExpressionNode, variables: Set<string>): void {
  switch (node.kind) {
    case "number":
      return;
    case "variable":
      variables.add(node.name);
      return;
    case "unary":
    case "sqrt":
      collectVariables(node.operand, variables);
      return;
    case "binary":
      collectVariables(node.left, variables);
      collectVariables(node.right, variables);
  }
}

export function validateExpression(source: string, allowedVariables: readonly string[] = []): void {
  const expression = parseExpression(source);
  const allowed = new Set(allowedVariables);
  const variables = new Set<string>();
  collectVariables(expression, variables);
  for (const variable of variables) {
    if (!allowed.has(variable)) {
      const guidance = allowed.size > 0
        ? `use one of: ${[...allowed].join(", ")}`
        : "this expression does not allow variables";
      throw new Error(`Variable "${variable}" is not available here; ${guidance}.`);
    }
  }
}

export function evaluateExpression(
  source: string,
  variables: Readonly<Record<string, number>> = {},
): number {
  for (const name of Object.keys(variables)) {
    if (!variableNamePattern.test(name)) {
      throw new Error(`Invalid variable name "${name}"; use letters, digits, and underscores.`);
    }
  }
  return evaluate(parseExpression(source), variables);
}

export function evaluateCheck(
  source: string,
  variables: Readonly<Record<string, number>> = {},
): boolean {
  const comparisons = source.match(/==/g)?.length ?? 0;
  if (comparisons !== 1) {
    throw new Error('A numerical check must contain exactly one "==" comparison.');
  }
  const [leftSource, rightSource] = source.split("==");
  const left = evaluateExpression(leftSource!, variables);
  const right = evaluateExpression(rightSource!, variables);
  const tolerance = Math.max(1e-12, 1e-9 * Math.max(Math.abs(left), Math.abs(right)));
  return Math.abs(left - right) <= tolerance;
}

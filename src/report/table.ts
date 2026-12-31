import Table from "cli-table3";
import pc from "picocolors";
import { a2aServersLine, coverageWarnings, diagnosticsLine, hostsLine, mcpToolRefsLine, plural } from "./diagnostics.js";
import { printable } from "./printable.js";
import type { Call, Report } from "./schema.js";
import { fitColumns } from "./table-width.js";

export interface TableOptions {
  /** Columns of the terminal; the table is never wider than this, within 80 to 160. Default: 120. */
  width?: number;
}

const HEAD = ["LINE", "METHOD", "PROVIDER", "PATH", "BODY"];
const MAX_BODY_KEYS = 5;
const MAX_PROVIDERS = 8;
const BAR = 24;

/** A rounded frame, columns held apart by space alone. */
const FRAME = {
  ...{ "top-left": "╭", "top-right": "╮", "bottom-left": "╰", "bottom-right": "╯", middle: " " },
  ...{ "top-mid": "─", "mid-mid": "─", "bottom-mid": "─" },
};
/** Drops the rule above a row: a rule opens each file, none separates its calls. */
const NO_RULE = { mid: "", "left-mid": "", "mid-mid": "", "right-mid": "", "top-mid": "" };

const METHOD_COLORS: Record<string, (s: string) => string> = {
  GET: pc.green,
  POST: pc.yellow,
  PUT: pc.blue,
  PATCH: pc.blue,
  DELETE: pc.red,
};

/** A cell's text, and the same text with its colors. */
interface Styled {
  text: string;
  styled: string;
}

const plain = (text: string, style: (s: string) => string = (s) => s): Styled => ({ text, styled: text && style(text) });
const join = (...parts: Styled[]): Styled => ({ text: parts.map((p) => p.text).join(""), styled: parts.map((p) => p.styled).join("") });

function bodyCell(c: Call): Styled {
  const b = c.body;
  if (!b) return plain("-", pc.dim);
  if (b.type !== "object") return plain(b.type);
  const keys = Object.keys(b.properties);
  const more = keys.length > MAX_BODY_KEYS ? `, +${keys.length - MAX_BODY_KEYS}` : "";
  const type = b.fromType ? plain(` ${printable(b.fromType)}`, pc.dim) : plain("");
  return join(plain(`{${printable(keys.slice(0, MAX_BODY_KEYS).join(", "))}${more}}`), type);
}

function providerCell(c: Call): Styled {
  const from = c.client === "sdk" ? "sdk" : c.framework ? printable(c.framework) : undefined;
  const name = plain(printable(c.provider), pc.cyan);
  return from ? join(name, plain(` ${from}`, pc.dim)) : name;
}

/** The path, its `{placeholders}` (what only a run would tell) in their own color. */
function pathCell(c: Call): Styled {
  const text = printable(c.pathTemplate);
  const path = { text, styled: text.replace(/\{[^{}]*\}/g, (m) => pc.magenta(m)) };
  // calls to one URL that name their operation elsewhere (JSON-RPC) differ by it
  const operation = plain(c.operation?.name ? ` ${printable(c.operation.name)}` : "");
  return join(path, operation, plain(c.via ? ` (${printable(c.via)})` : "", pc.dim));
}

function callCells(c: Call): Styled[] {
  const method = printable(c.method);
  const color = METHOD_COLORS[method] ?? pc.magenta;
  return [plain(String(c.location.line), pc.dim), plain(method, (s) => pc.bold(color(s))), providerCell(c), pathCell(c), bodyCell(c)];
}

/** One section per file (`src/billing.ts  typescript`), then one row per call in it. */
function callsTable(calls: Call[], width: number): string {
  const rows = calls.map((call) => ({ call, cells: callCells(call) }));
  const natural = HEAD.map((h, i) => rows.reduce((max, r) => Math.max(max, r.cells[i]!.text.length), h.length));
  const table = new Table({
    head: HEAD.map((h) => pc.dim(h)),
    colWidths: fitColumns(natural, width),
    colAligns: ["right", "left", "left", "left", "left"],
    chars: FRAME,
    wordWrap: true,
    style: { head: [], border: ["gray"] },
  });
  let file: string | undefined;
  for (const { call, cells } of rows) {
    if (call.location.file !== file) {
      file = call.location.file;
      const content = `${pc.bold(printable(file))}  ${pc.dim(call.location.language)}`;
      table.push([{ colSpan: HEAD.length, hAlign: "left", content }]);
    }
    table.push(cells.map((c) => ({ content: c.styled, chars: NO_RULE })));
  }
  return table.toString();
}

/** `stripe  ━━━━━━━━  2`, the most called provider first, each bar in proportion to it. */
function providerBars(byProvider: Record<string, number>): string {
  const all = Object.entries(byProvider).sort((a, b) => b[1] - a[1]);
  const shown = all.slice(0, MAX_PROVIDERS).map(([name, n]) => ({ name: printable(name), n }));
  const nameWidth = Math.max(...shown.map((p) => p.name.length));
  const most = shown[0]?.n ?? 1;
  const lines = shown.map(({ name, n }) => {
    const bar = "━".repeat(Math.max(1, Math.round((n / most) * BAR)));
    return `  ${pc.cyan(name.padEnd(nameWidth))}  ${pc.green(bar)}${" ".repeat(BAR - bar.length)}  ${pc.bold(String(n))}`;
  });
  if (all.length > shown.length) lines.push(pc.dim(`  +${plural(all.length - shown.length, "other provider", "other providers")}`));
  return lines.join("\n");
}

/** What the scan read and what it may have missed, one line each. */
function notes(report: Report): string[] {
  const { diagnostics: d, coverage } = report;
  const lines: string[] = [];
  if (d) lines.push(d.complete ? `${pc.green("✔")} ${pc.dim(diagnosticsLine(d))}` : pc.yellow(`⚠ ${diagnosticsLine(d)}`));
  if (!coverage) return lines;
  const facts = [
    coverage.hosts && hostsLine(coverage.hosts),
    coverage.mcpToolRefs && mcpToolRefsLine(coverage.mcpToolRefs),
    coverage.a2aServers && a2aServersLine(coverage.a2aServers),
  ];
  for (const fact of facts) if (fact) lines.push(pc.dim(`  ${printable(fact)}`));
  for (const w of coverageWarnings(coverage)) lines.push(pc.yellow(`⚠ ${w}`));
  return lines;
}

/** The calls file by file, the providers they reach, then what the scan read. */
export function toTable(report: Report, options: TableOptions = {}): string {
  const { calls, stats } = report;
  const footer = `${notes(report).join("\n")}\n`;
  if (calls.length === 0) return `\n${pc.bold("No API calls found")}\n\n${footer}`;
  const files = new Set(calls.map((c) => c.location.file)).size;
  const providers = Object.keys(stats.byProvider).length;
  const title = `${plural(stats.callsFound, "API call", "API calls")} to ${plural(providers, "provider", "providers")} in ${plural(files, "file", "files")}`;
  return `${callsTable(calls, options.width ?? 120)}\n\n  ${pc.bold(title)}\n\n${providerBars(stats.byProvider)}\n\n${footer}`;
}

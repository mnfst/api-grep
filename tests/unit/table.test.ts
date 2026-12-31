import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import { finalizeReport } from "../../src/report/json.js";
import type { Report } from "../../src/report/schema.js";
import { fitColumns } from "../../src/report/table-width.js";
import { toTable } from "../../src/report/table.js";
import { scan } from "../../src/scan.js";

const lines = (report: Report, width?: number): string[] => stripVTControlCharacters(toTable(report, { width })).split("\n");
const framed = (all: string[]): string[] => all.filter((l) => /^[╭│├╰]/.test(l));

describe("toTable", () => {
  let report: Report;
  beforeAll(async () => {
    const dir = path.join(import.meta.dirname, "..", "fixtures", "polyglot");
    report = finalizeReport(await scan({ dir, repo: "polyglot" }));
  });

  it("frames every line at one width, within the terminal's", () => {
    for (const width of [80, 100, 140]) {
      const widths = new Set(framed(lines(report, width)).map((l) => l.length));
      expect(widths.size).toBe(1);
      expect([...widths][0]).toBeLessThanOrEqual(width);
    }
  });

  it("opens one section per file and rules none of its calls apart", () => {
    const table = framed(lines(report));
    const files = new Set(report.calls.map((c) => c.location.file));
    expect(table.filter((l) => l.startsWith("├"))).toHaveLength(files.size);
    for (const file of files) expect(table.filter((l) => l.startsWith(`│ ${file}  `))).toHaveLength(1);
  });

  it("sums up the calls and draws the most called provider first", () => {
    const all = lines(report);
    expect(all.some((l) => /^ {2}\d+ API calls? to \d+ providers? in \d+ files?$/.test(l))).toBe(true);
    const bars = all.filter((l) => l.includes("━")).map((l) => Number(l.trim().split(/\s+/).at(-1)));
    expect(bars.length).toBeGreaterThan(0);
    expect(bars).toEqual([...bars].sort((a, b) => b - a));
  });

  it("says so when nothing was found", () => {
    const empty: Report = { ...report, calls: [], stats: { ...report.stats, callsFound: 0, byProvider: {} } };
    const out = lines(empty).join("\n");
    expect(out).toContain("No API calls found");
    expect(out).not.toContain("╭");
  });

  it("prints control characters of the scanned code escaped", () => {
    const [first] = report.calls;
    const hostile: Report = { ...report, calls: [{ ...first!, pathTemplate: "/a\u001b]0;x\u0007", location: { ...first!.location, file: "a\u001b[2J.ts" } }] };
    const out = toTable(hostile);
    expect(out).toContain("a\\u001b[2J.ts");
    expect(out).not.toContain("\u001b]0");
  });
});

describe("fitColumns", () => {
  const total = (widths: number[]): number => widths.reduce((a, b) => a + b, 0) + widths.length + 1;

  it("gives each column its text when there is room", () => {
    expect(fitColumns([4, 6, 10, 20, 15], 120)).toEqual([6, 8, 12, 22, 17]);
  });

  it("shares a narrow terminal between the path and the body", () => {
    const widths = fitColumns([4, 6, 50, 90, 70], 100);
    expect(total(widths)).toBe(100);
    expect(widths[3]).toBeGreaterThan(widths[4]!);
  });

  it("stays between 80 and 160 columns", () => {
    expect(total(fitColumns([4, 6, 10, 300, 300], 20))).toBe(80);
    expect(total(fitColumns([4, 6, 10, 300, 300], 900))).toBe(160);
  });
});

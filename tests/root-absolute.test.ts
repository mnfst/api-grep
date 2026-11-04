import { describe, expect, it } from "vitest";
import { resolveRootAbsolute } from "../src/root-absolute.js";

describe("resolveRootAbsolute", () => {
  const files = new Set(["/repo/ui/common/api.js", "/repo/common/api.js"]);
  const resolve = (spec: string, from: string) => {
    const p = from.slice(0, from.lastIndexOf("/")) + spec.slice(1);
    return files.has(p) ? p : undefined;
  };

  it("takes the nearest directory above the file that has the path", () => {
    expect(resolveRootAbsolute("/common/api.js", "/repo/ui/pages/admin/page.js", resolve)).toBe("/repo/ui/common/api.js");
  });

  it("reads neither a bare nor a protocol-relative name", () => {
    expect(resolveRootAbsolute("common/api.js", "/repo/ui/page.js", resolve)).toBeUndefined();
    expect(resolveRootAbsolute("//cdn.example.com/api.js", "/repo/ui/page.js", resolve)).toBeUndefined();
  });

  it("gives nothing when no directory has the path", () => {
    expect(resolveRootAbsolute("/missing.js", "/repo/ui/page.js", resolve)).toBeUndefined();
  });
});

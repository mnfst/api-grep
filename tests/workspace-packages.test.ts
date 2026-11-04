import { describe, expect, it } from "vitest";
import { scanFixture } from "./fixture-helpers.js";

describe("packages of a monorepo imported by name", () => {
  it("follows an app's calls into the repository's own packages, by import and by require", async () => {
    const r = await scanFixture("monorepo-packages", { exclude: [] });
    const of = (file: string) => r.calls.filter((c) => c.location.file === file).map((c) => [c.location.line, c.provider, c.method, c.pathTemplate, c.via]);
    expect(of("apps/web/src/lamps.ts")).toEqual([
      // the package's entry from its `exports` (its `main` is a build output the repository lacks)
      [5, "api.example-lantern.com", "GET", "/v2/lamps", "wrapper:getJson"],
      // an axios instance the package's factory returns
      [6, "api.example-lantern.com", "PATCH", "/v2/lamps/{id}", undefined],
      // an `exports` subpath
      [7, "events.example-lantern.com", "POST", "/v1/track", "wrapper:track"],
      // a vendored package named as an SDK still reads as the SDK
      [8, "openai", "POST", "/v1/chat/completions", undefined],
      // a factory passing the caller's options on (`{ ...rest } = config ?? {}`): the caller's base URL
      [11, "status.example-lantern.com", "GET", "/v1/health", undefined],
    ]);
    expect(of("apps/worker/index.js")).toEqual([[4, "api.example-lantern.com", "GET", "/v2/lamps/stale", "wrapper:getJson"]]);
    expect(r.coverage!.sdks.map((s) => [s.package, s.status])).toEqual([["openai", "ok"]]);
  });
});

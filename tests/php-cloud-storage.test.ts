import { describe, expect, it } from "vitest";
import type { Call } from "../src/report/schema.js";
import { at, scanFixture } from "./fixture-helpers.js";

const keys = (c: Call): string[] => Object.keys((c.body as { properties?: object } | undefined)?.properties ?? {}).sort();
const base = { provider: "google", host: "storage.googleapis.com", authScheme: "bearer" };

describe("google/cloud-storage (PHP)", () => {
  it("reads bucket, object, ACL, IAM and client calls, and leaves out references and local signing", async () => {
    const r = await scanFixture("php/sdk/gcs");
    const f = "Gallery.php";
    expect(at(r, f, 19)).toMatchObject({ ...base, method: "POST", pathTemplate: "/upload/storage/v1/b/photo-bucket/o", bodyEncoding: "multipart", sdk: { package: "google/cloud-storage", chain: "bucket.upload" } });
    expect(at(r, f, 25)).toMatchObject({ method: "GET", pathTemplate: "/storage/v1/b/photo-bucket/o/{object}", query: ["alt"], sdk: { chain: "bucket.object.downloadAsString" } });
    expect(at(r, f, 30)).toMatchObject({ method: "DELETE", pathTemplate: "/storage/v1/b/photo-bucket/o/albums/old.jpg" });
    expect(at(r, f, 35)).toMatchObject({ method: "GET", pathTemplate: "/storage/v1/b/photo-bucket/o" });
    expect(at(r, f, 41)).toMatchObject({ method: "POST", pathTemplate: "/storage/v1/b/photo-bucket/o/{sourceObject}/copyTo/b/archive-bucket/o/old/{name}" });
    expect(at(r, f, 42)).toMatchObject({ method: "PATCH", pathTemplate: "/storage/v1/b/photo-bucket/o/{object}" });
    expect(keys(at(r, f, 42))).toEqual(["metadata"]);
    expect(at(r, f, 43)).toMatchObject({ method: "HEAD", pathTemplate: "/storage/v1/b/photo-bucket/o/{object}" });
    expect(at(r, f, 48)).toMatchObject({ method: "POST", pathTemplate: "/storage/v1/b/photo-bucket/acl", sdk: { chain: "bucket.acl.add" } });
    expect(keys(at(r, f, 48))).toEqual(["entity", "role"]);
    expect(at(r, f, 49)).toMatchObject({ method: "GET", pathTemplate: "/storage/v1/b/photo-bucket/iam" });
    expect(at(r, f, 54)).toMatchObject({ method: "GET", pathTemplate: "/storage/v1/b" });
    expect(at(r, f, 57)).toMatchObject({ method: "POST", pathTemplate: "/storage/v1/b", sdk: { chain: "createBucket" } });
    expect(keys(at(r, f, 57))).toEqual(["location", "name"]);
    expect(r.calls).toHaveLength(11);
    expect(r.coverage?.sdks.map((s) => [s.package, s.status])).toEqual([["google/cloud-storage", "ok"]]);
  });
});

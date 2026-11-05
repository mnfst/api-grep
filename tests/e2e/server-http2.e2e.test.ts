import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { connect, type ClientHttp2Session } from "node:http2";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Report } from "../../src/report/schema.js";
import { packDirectory, tarball } from "../tarball.js";
import { CLI, FIXTURES, ROOT } from "./helpers.js";

const TOKEN = "e2e-token-0123456789";

interface Server {
  child: ChildProcess;
  base: string;
  tmp: string;
}

const servers: Server[] = [];
function start(env: Record<string, string>): Promise<Server> {
  const tmp = mkdtempSync(path.join(tmpdir(), "api-grep-e2e-h2-"));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, "serve", "--port", "0"], { cwd: ROOT, env: { ...process.env, TMPDIR: tmp, ...env } });
    let out = "";
    child.stdout.on("data", (d: Buffer) => {
      out += d.toString();
      const listening = /listening on (http:\/\/\S+)/.exec(out);
      if (listening) {
        const server = { child, base: listening[1]!, tmp };
        servers.push(server);
        resolve(server);
      }
    });
    child.on("exit", (code) => reject(new Error(`serve exited with ${code}: ${out}`)));
  });
}

const leftovers = (server: Server): string[] => readdirSync(server.tmp).filter((name) => name.startsWith("api-grep-serve-"));

interface Answer {
  status: number;
  body: string;
}

/** One request over cleartext HTTP/2 (prior knowledge, as Cloud Run's `--use-http2` sends it). */
function h2(session: ClientHttp2Session, path: string, opts: { method?: string; headers?: Record<string, string>; body?: Buffer } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const stream = session.request({ ":method": opts.method ?? "GET", ":path": path, ...opts.headers });
    let status = 0;
    let body = "";
    stream.on("response", (headers) => (status = Number(headers[":status"])));
    stream.on("data", (d: Buffer) => (body += d.toString()));
    stream.on("end", () => resolve({ status, body }));
    stream.on("error", reject);
    stream.end(opts.body);
  });
}

const scanHeaders = { authorization: `Bearer ${TOKEN}`, "content-type": "application/gzip" };

let server: Server;
let session: ClientHttp2Session;
beforeAll(async () => {
  server = await start({ API_GREP_TOKEN: TOKEN });
  session = connect(server.base);
});
afterAll(() => {
  session?.close();
  for (const s of servers) {
    s.child.kill();
    rmSync(s.tmp, { recursive: true, force: true });
  }
});

describe("api-grep serve over HTTP/2", () => {
  it("answers HTTP/2 and HTTP/1.1 on the same port", async () => {
    expect((await h2(session, "/v1/health")).status).toBe(200);
    expect((await fetch(`${server.base}/v1/health`)).status).toBe(200);
  });

  it("scans an archive over the 32 MiB an HTTP/1 request may carry on Cloud Run", async () => {
    const fixture = await packDirectory(FIXTURES, "gotky");
    const small = await h2(session, "/v1/scan?examples=1", { method: "POST", headers: scanHeaders, body: fixture });
    expect(small.status).toBe(200);
    expect((JSON.parse(small.body) as Report).calls.map((c) => c.location.file)).toContain("ky.ts");
    const big = tarball([
      { path: "repo/a.ts", body: 'export const a = () => fetch("https://api.example.com/a");' },
      { path: "repo/blob.bin", body: randomBytes(34 * 1024 * 1024) },
    ]);
    expect(big.length).toBeGreaterThan(32 * 1024 * 1024);
    const answer = await h2(session, "/v1/scan", { method: "POST", headers: scanHeaders, body: big });
    expect(answer.status).toBe(200);
    expect((JSON.parse(answer.body) as Report).calls.map((c) => c.location.file)).toEqual(["a.ts"]);
  });

  it("refuses without the token and leaves nothing on disk when a client goes away", async () => {
    expect((await h2(session, "/v1/scan", { method: "POST" })).status).toBe(401);
    const body = tarball([{ path: "repo/big.bin", body: randomBytes(4 * 1024 * 1024) }]);
    const stream = session.request({ ":method": "POST", ":path": "/v1/scan", ...scanHeaders });
    stream.on("error", () => undefined);
    stream.write(body.subarray(0, body.length / 2));
    await expect.poll(() => leftovers(server).length, { timeout: 10_000 }).toBe(1);
    stream.close();
    await expect.poll(() => leftovers(server).length, { timeout: 10_000 }).toBe(0);
    expect((await h2(session, "/v1/health")).status).toBe(200);
  });

  it("answers a loopback request without a token, the host named by :authority", async () => {
    const open = await start({ API_GREP_TOKEN: "" });
    const local = connect(open.base);
    try {
      expect((await h2(local, "/v1/health")).status).toBe(200);
      expect((await h2(local, "/v1/scan", { method: "POST", headers: { "content-type": "text/plain" } })).status).toBe(415);
    } finally {
      local.close();
    }
  });
});

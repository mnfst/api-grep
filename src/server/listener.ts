import { createServer as createHttp1, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttp2 } from "node:http2";
import { createServer as createTcp, type Server, type Socket } from "node:net";
import { Duplex } from "node:stream";

/** What an HTTP/2 client sends first on a cleartext connection (h2c with prior knowledge, RFC 9113 §3.3). */
const PREFACE = Buffer.from("PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n");
/**
 * Flow-control window of a connection and of each stream. HTTP/2's default (64 KiB) would make an upload of hundreds
 * of megabytes wait on a window update every 64 KiB.
 */
const WINDOW = 16 * 1024 * 1024;

export type RequestListener = (req: IncomingMessage, res: ServerResponse) => void;

/**
 * One port for HTTP/1.1 and cleartext HTTP/2. Cloud Run's HTTP/1 requests are capped at 32 MiB; with HTTP/2 end to
 * end (`--use-http2`) it forwards larger ones as h2c, and nothing tells the container which protocol a connection
 * speaks but its first bytes: the HTTP/2 preface goes to the HTTP/2 server, anything else to the HTTP/1.1 one.
 * Node's compatibility API gives HTTP/2 requests the shape of HTTP/1.1 ones, so the handler is the same.
 */
export function dualProtocolServer(listener: RequestListener): { server: Server; closeAll: () => void } {
  const http1 = createHttp1(listener);
  const http2 = createHttp2({ settings: { initialWindowSize: WINDOW } }, listener as unknown as Parameters<typeof createHttp2>[1]);
  http2.on("session", (session) => session.on("connect", () => session.setLocalWindowSize(WINDOW)));
  const sockets = new Set<Socket>();
  const server = createTcp((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    route(socket, (head, isHttp2) => {
      if (isHttp2) return void http2.emit("connection", replaying(socket, head));
      socket.unshift(head);
      http1.emit("connection", socket);
      socket.resume();
    });
  });
  const closeAll = (): void => {
    http1.closeAllConnections();
    for (const socket of sockets) socket.destroy();
  };
  return { server, closeAll };
}

/** Reads until the bytes received tell the preface from anything else, and hands them over paused. */
function route(socket: Socket, to: (head: Buffer, isHttp2: boolean) => void): void {
  let head = Buffer.alloc(0);
  const onData = (chunk: Buffer): void => {
    head = Buffer.concat([head, chunk]);
    const n = Math.min(head.length, PREFACE.length);
    const matches = head.subarray(0, n).equals(PREFACE.subarray(0, n));
    if (matches && head.length < PREFACE.length) return;
    socket.off("data", onData);
    socket.pause();
    to(head, matches);
  };
  socket.on("data", onData);
}

/**
 * The socket as a stream that gives `head` first. An HTTP/2 session reads its socket's handle directly, so bytes put
 * back with `unshift` would never reach it (it answers the lost preface with a GOAWAY).
 */
function replaying(socket: Socket, head: Buffer): Duplex {
  const stream = new Duplex({
    read: () => void socket.resume(),
    write: (chunk: Buffer, _encoding, done) => void socket.write(chunk, done),
    final: (done) => void socket.end(done),
    destroy: (err, done) => {
      socket.destroy(err ?? undefined);
      done(err);
    },
  });
  stream.push(head);
  socket.on("data", (chunk: Buffer) => {
    if (!stream.push(chunk)) socket.pause();
  });
  socket.once("end", () => stream.push(null));
  socket.once("close", () => stream.destroy());
  socket.once("error", (err) => stream.destroy(err));
  return stream;
}

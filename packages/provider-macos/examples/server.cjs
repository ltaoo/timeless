const http = require("node:http");
const { createHash } = require("node:crypto");
const { writeFileSync } = require("node:fs");
const { parseArgs } = require("node:util");

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "0" },
    "port-file": { type: "string" },
  },
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535)
  throw new Error("Invalid port");

// A loopback-only demo server, also used by native integration tests.
const server = http.createServer((request, response) => {
  if (request.url === "/cache") {
    response.setHeader("Cache-Control", "max-age=3600");
    response.setHeader("Content-Type", "application/json");
    return response.end('{"cached":true}');
  }
  if (request.url === "/text") return response.end("plain text");
  if (request.url === "/slow")
    return setTimeout(() => response.end("{}"), 3000);
  if (request.url === "/status") {
    response.writeHead(422, { "Content-Type": "application/json" });
    return response.end(JSON.stringify({ error: "invalid item" }));
  }
  let body = "";
  let bodyBytes = 0;
  request.setEncoding("utf8");
  request.on("data", (chunk) => {
    bodyBytes += Buffer.byteLength(chunk);
    if (bodyBytes > 65536) {
      if (!response.writableEnded) {
        response.writeHead(413);
        response.end('{"error":"Request body exceeds 64 KiB"}');
      }
      return;
    }
    body += chunk;
  });
  request.on("end", () => {
    if (response.writableEnded) return;
    response.setHeader("Content-Type", "application/json");
    let data;
    try {
      data = body ? JSON.parse(body) : null;
    } catch {
      response.writeHead(400);
      response.end('{"error":"Invalid JSON"}');
      return;
    }
    response.end(
      JSON.stringify({
        method: request.method,
        url: request.url,
        headers: request.headers,
        body: data,
      }),
    );
  });
});
server.on("upgrade", (request, socket) => {
  if (request.url === "/reject") {
    socket.end("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
    return;
  }
  const key = createHash("sha1")
    .update(
      request.headers["sec-websocket-key"] +
        "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
    )
    .digest("base64");
  const protocol = request.headers["sec-websocket-protocol"]
    ?.split(",")[0]
    .trim();
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n${protocol ? `Sec-WebSocket-Protocol: ${protocol}\r\n` : ""}\r\n`,
  );
  function send(opcode, data) {
    const body = Buffer.from(data);
    const header =
      body.length < 126
        ? Buffer.from([0x80 | opcode, body.length])
        : Buffer.from([
            0x80 | opcode,
            126,
            body.length >> 8,
            body.length & 255,
          ]);
    socket.write(Buffer.concat([header, body]));
  }
  send(
    1,
    JSON.stringify({
      url: request.url,
      authorization: request.headers.authorization,
      protocol,
    }),
  );
  let buffered = Buffer.alloc(0);
  // shortcut: unfragmented demo messages up to 64 KiB; use a full WS server for larger/fragmented frames.
  socket.on("data", (chunk) => {
    buffered = Buffer.concat([buffered, chunk]);
    while (buffered.length >= 2) {
      const opcode = buffered[0] & 15;
      const masked = !!(buffered[1] & 128);
      let length = buffered[1] & 127;
      let offset = 2;
      if (length === 127) return socket.destroy();
      if (length === 126) {
        if (buffered.length < 4) return;
        length = buffered.readUInt16BE(2);
        offset = 4;
      }
      const header = offset + (masked ? 4 : 0);
      if (buffered.length < header + length) return;
      const body = Buffer.from(buffered.subarray(header, header + length));
      if (masked)
        for (let index = 0; index < length; index++)
          body[index] ^= buffered[offset + (index % 4)];
      buffered = buffered.subarray(header + length);
      if (opcode === 8) {
        send(8, body);
        socket.end();
        return;
      }
      if (opcode === 9) send(10, body);
      else if (body.toString() === "server-close") {
        send(8, Buffer.concat([Buffer.from([3, 233]), Buffer.from("bye")]));
        socket.end();
        return;
      } else send(opcode, body);
    }
  });
  socket.on("error", () => {});
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  const actual = server.address().port;
  if (values["port-file"]) writeFileSync(values["port-file"], String(actual));
  else
    console.log(
      `Provider demo: http://127.0.0.1:${actual}/json · ws://127.0.0.1:${actual}/events`,
    );
});

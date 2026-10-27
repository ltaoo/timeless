import { Result } from "@timeless/timeless";
import type {
  SocketClientCore,
  SocketConnection,
  SocketOpenOptions,
} from "@timeless/inner-kit";
import { native_bridge, native_headers, type SocketPayload } from "./bridge";

export type MacOSSocketProviderOptions = {
  protocols?:
    | string
    | string[]
    | ((options: SocketOpenOptions) => string | string[] | undefined);
};

function encode_message(data: unknown): SocketPayload {
  if (typeof data === "string") return { text: data };
  if (data instanceof ArrayBuffer)
    return { bytes: Array.from(new Uint8Array(data)) };
  if (ArrayBuffer.isView(data))
    return {
      bytes: Array.from(
        new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      ),
    };
  const text = JSON.stringify(data);
  if (text === undefined)
    throw new TypeError("WebSocket message must be serializable");
  return { text };
}

export function connect(
  client: SocketClientCore,
  options: MacOSSocketProviderOptions = {},
) {
  client.open = async (input) => {
    if (input.signal.aborted) return Result.Err("连接已取消");
    if (typeof input.endpoint !== "string")
      return Result.Err("SocketOpenOptions.endpoint 必须是字符串");
    try {
      const bridge = native_bridge();
      const url = (
        /^(?:https?|wss?):\/\//i.test(input.endpoint)
          ? input.endpoint
          : input.hostname + input.endpoint
      ).replace(/^http/i, "ws");
      const protocols =
        typeof options.protocols === "function"
          ? options.protocols(input)
          : options.protocols;
      return await new Promise<ReturnType<typeof Result.Ok<SocketConnection>>>(
        (resolve) => {
          let handle: number | undefined;
          let opened = false;
          let closed = false;
          let settled = false;
          const settle = (
            result: ReturnType<typeof Result.Ok<SocketConnection>>,
          ) => {
            if (settled) return;
            settled = true;
            resolve(result);
          };
          const connection: SocketConnection = {
            async send(data) {
              if (!opened || closed) return Result.Err("WebSocket 未连接");
              try {
                const payload = encode_message(data);
                return await new Promise<ReturnType<typeof Result.Ok<null>>>(
                  (done) => {
                    bridge.sendSocket(handle!, payload, (error) =>
                      done(error ? Result.Err(error) : Result.Ok(null)),
                    );
                  },
                );
              } catch (error) {
                return Result.Err(error as Error);
              }
            },
            close(code = 1000, reason = "") {
              if (closed) return Result.Ok(null);
              if (
                code !== 1000 &&
                (!Number.isInteger(code) || code < 3000 || code > 4999)
              )
                return Result.Err("Invalid WebSocket close code");
              try {
                if (unescape(encodeURIComponent(reason)).length > 123)
                  return Result.Err("WebSocket close reason exceeds 123 bytes");
                if (handle !== undefined)
                  bridge.closeSocket(handle, code, reason);
              } catch (error) {
                return Result.Err(error as Error);
              }
              closed = true;
              input.signal.removeEventListener("abort", abort);
              settle(Result.Err("WebSocket closed before open"));
              return Result.Ok(null);
            },
          };
          const abort = () => {
            connection.close(1000, "connect canceled");
            settle(Result.Err("连接已取消"));
          };
          input.signal.addEventListener("abort", abort, { once: true });
          try {
            handle = bridge.openSocket(
              {
                url,
                headers: native_headers(input.headers),
                query: Object.fromEntries(
                  Object.entries(input.query ?? {})
                    .filter(
                      ([, value]) => value !== null && value !== undefined,
                    )
                    .map(([key, value]) => [key, String(value)]),
                ),
                protocols:
                  protocols === undefined
                    ? []
                    : typeof protocols === "string"
                      ? [protocols]
                      : protocols,
              },
              (event) => {
                if (event.type === "open") {
                  if (closed) return;
                  opened = true;
                  settle(Result.Ok(connection));
                } else if (event.type === "message") {
                  if (closed) return;
                  let data: unknown = event.bytes
                    ? new Uint8Array(event.bytes).buffer
                    : event.text;
                  if (typeof data === "string") {
                    try {
                      data = JSON.parse(data);
                    } catch {}
                  }
                  input.onMessage(data, { event, receivedAt: Date.now() });
                } else if (event.type === "error") {
                  const error = new Error(event.error ?? "WebSocket error");
                  if (!settled) settle(Result.Err(error));
                  else if (!closed) input.onError(error);
                } else if (event.type === "close") {
                  const notify = opened;
                  closed = true;
                  input.signal.removeEventListener("abort", abort);
                  if (!settled)
                    settle(
                      Result.Err(
                        event.reason || "WebSocket closed before open",
                      ),
                    );
                  else if (notify)
                    input.onClose({
                      code: event.code,
                      reason: event.reason,
                      clean: event.clean,
                      event,
                    });
                }
              },
            );
          } catch (error) {
            closed = true;
            input.signal.removeEventListener("abort", abort);
            settle(Result.Err(error as Error));
          }
        },
      );
    } catch (error) {
      return Result.Err(error as Error);
    }
  };
  return client;
}

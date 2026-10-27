import { Result } from "@timeless/timeless";
import type { HttpClientCore } from "@timeless/inner-kit";
import { native_bridge, native_headers } from "./bridge";

export type MacOSHttpClientProviderOptions = { timeout?: number };

export function connect(
  store: HttpClientCore,
  options: MacOSHttpClientProviderOptions = {},
) {
  const requests = new Set<{ id?: string; abort: () => void }>();
  store.fetch = async (input) => {
    const timeout = input.timeout ?? store.timeout ?? options.timeout;
    if (timeout !== undefined && (!Number.isFinite(timeout) || timeout < 0))
      throw new RangeError("Request timeout must be non-negative");
    if (typeof input.url !== "string")
      throw new TypeError("HTTP URL must be a string");
    if (input.signal?.aborted) throw input.signal.reason;
    if (typeof FormData !== "undefined" && input.data instanceof FormData)
      throw new TypeError("provider-macos HTTP expects a JSON body");
    const bridge = native_bridge();
    const headers = native_headers(input.headers);
    const body =
      input.data !== undefined && input.method !== "GET"
        ? JSON.stringify(input.data)
        : undefined;
    if (
      body !== undefined &&
      !Object.keys(headers).some((key) => key.toLowerCase() === "content-type")
    )
      headers["Content-Type"] = "application/json";
    return new Promise((resolve, reject) => {
      let handle: number | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let settled = false;
      const cleanup = () => {
        settled = true;
        if (timer !== undefined) clearTimeout(timer);
        input.signal?.removeEventListener("abort", abort);
        requests.delete(request);
      };
      const cancel = (reason: unknown) => {
        if (settled) return;
        cleanup();
        if (handle !== undefined) bridge.cancelHttp(handle);
        reject(reason);
      };
      const abort = () =>
        cancel(
          input.signal?.reason ??
            Object.assign(new Error("Request cancelled"), {
              name: "AbortError",
            }),
        );
      const request = { id: input.id, abort };
      requests.add(request);
      input.signal?.addEventListener("abort", abort, { once: true });
      if (timeout)
        timer = setTimeout(
          () =>
            cancel(
              Object.assign(new Error("Request timed out"), {
                name: "TimeoutError",
              }),
            ),
          timeout,
        );
      try {
        handle = bridge.http(
          {
            url: input.url as string,
            method: input.method,
            headers,
            body,
            cache: input.cache,
          },
          (response) => {
            if (settled) return;
            if (response.error) {
              cleanup();
              reject(new Error(response.error));
              return;
            }
            let data = null;
            try {
              data = JSON.parse(response.body ?? "");
            } catch {
              /* Match the Web provider's non-JSON response behavior. */
            }
            cleanup();
            resolve({
              ok: response.status! >= 200 && response.status! < 300,
              status: response.status,
              data,
              json: async () => data,
            });
          },
        );
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  };
  store.cancel = (id) => {
    const matched = [...requests].filter((request) => request.id === id);
    if (!matched.length) return Result.Err("没有找到对应请求");
    for (const request of matched) request.abort();
    return Result.Ok(null);
  };
  return store;
}

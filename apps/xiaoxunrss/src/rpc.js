export function createRpcClient(bridge = globalThis.__nativeBridge_rpc) {
  const pending = new Set();
  let disposed = false;
  return {
    call(method, params = {}) {
      if (disposed) return Promise.reject(Error("RPC client is closed"));
      if (typeof bridge !== "function")
        return Promise.reject(
          Error("Native RPC requires the macOS RPC example host"),
        );
      return new Promise((resolve, reject) => {
        const request = { reject, timer: null };
        function finish(output, failure) {
          if (!pending.delete(request)) return;
          clearTimeout(request.timer);
          try {
            if (failure) throw Error(failure);
            const response = JSON.parse(output);
            if (!response || typeof response !== "object")
              throw Error("Invalid RPC response");
            if (response.error) throw Error(response.error);
            if (!Object.hasOwn(response, "result"))
              throw Error("RPC response has no result");
            resolve(response.result);
          } catch (error) {
            reject(error);
          }
        }
        pending.add(request);
        request.timer = setTimeout(
          () => finish(null, "RPC request timed out"),
          10000,
        );
        try {
          bridge(JSON.stringify({ method, params }), finish);
        } catch (error) {
          finish(null, error.message);
        }
      });
    },
    destroy() {
      disposed = true;
      for (const request of pending) {
        clearTimeout(request.timer);
        request.reject(Error("RPC client is closed"));
      }
      pending.clear();
    },
  };
}

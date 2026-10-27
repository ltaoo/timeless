async function verify_provider(base_url) {
  const { create_storage_client, provide_http_client, provide_socket_client } =
    Timeless.ProviderMacOS;
  const { HttpClientCore, SocketClientCore, ChannelCore } = Timeless.kit;
  function check(value, message) {
    if (!value) throw new Error(message);
  }
  const storage = create_storage_client();
  check(storage.getItem("missing") === null, "Missing storage returns null");
  storage.setItem("settings", JSON.stringify({ theme: "dark", title: "中文" }));
  check(
    JSON.parse(create_storage_client().getItem("settings")).title === "中文",
    "Storage persists across clients",
  );
  storage.setItem("empty", "");
  check(storage.getItem("empty") === "", "Empty storage values survive");
  storage.removeItem("empty");
  check(storage.getItem("empty") === null, "Storage removes values");
  storage.clear();
  check(storage.getItem("settings") === null, "Storage clears its own keys");

  const client = provide_http_client(
    new HttpClientCore({
      hostname: base_url,
      headers: { "X-Provider": "macos" },
    }),
  );
  const get = await client.get("/json", { q: "中文 /?" });
  check(!get.error && get.data.method === "GET", "HTTP GET succeeds");
  check(
    decodeURIComponent(get.data.url.split("q=")[1]) === "中文 /?",
    "HTTP query is encoded",
  );
  check(get.data.headers["x-provider"] === "macos", "HTTP headers arrive");
  for (const method of ["post", "put", "patch"]) {
    const result = await client[method]("/json", { value: "中文" });
    check(
      !result.error &&
        result.data.method === method.toUpperCase() &&
        result.data.body.value === "中文",
      "JSON body arrives for " + method,
    );
  }
  const deleted = await client.del("/json", { body: { id: 3 } });
  check(!deleted.error && deleted.data.body.id === 3, "DELETE body arrives");
  const status = await client.get("/status");
  check(
    status.error?.message === "invalid item",
    "HTTP error body is preserved",
  );
  const text = await client.get("/text");
  check(!text.error && text.data === null, "Non-JSON matches Web provider");
  const invalid_json = await new Promise((resolve) =>
    __timeless_macos.http(
      { url: base_url + "/json", method: "POST", headers: {}, body: "{" },
      resolve,
    ),
  );
  check(
    invalid_json.status === 400,
    "Demo server rejects malformed JSON without exiting",
  );
  const oversized = await new Promise((resolve) =>
    __timeless_macos.http(
      {
        url: base_url + "/json",
        method: "POST",
        headers: {},
        body: "x".repeat(65537),
      },
      resolve,
    ),
  );
  check(oversized.status === 413, "Demo server bounds request bodies");
  const slow = client.get("/slow", undefined, { id: "cancel" });
  check(!client.cancel("cancel").error, "Cancellation finds the request");
  check(
    !!(await slow).error && !!client.cancel("cancel").error,
    "Cancellation settles and releases the request",
  );
  let timed_out = false;
  try {
    await client.fetch({ url: base_url + "/slow", method: "GET", timeout: 10 });
  } catch (error) {
    timed_out = error.name === "TimeoutError";
  }
  check(timed_out, "HTTP timeout uses the native timer and cancels transport");
  await client.fetch({
    url: base_url + "/cache",
    method: "GET",
    cache: "no-store",
  });
  let cache_miss = false;
  try {
    await client.fetch({
      url: base_url + "/cache",
      method: "GET",
      cache: "only-if-cached",
    });
  } catch {
    cache_miss = true;
  }
  check(cache_miss, "no-store must not populate the native HTTP cache");

  const controller = new AbortController();
  const messages = [];
  let receive;
  const next_message = () =>
    messages.length
      ? Promise.resolve(messages.shift())
      : new Promise((resolve) => {
          receive = resolve;
        });
  const socket = provide_socket_client(new SocketClientCore(), {
    protocols: "events.v1",
  });
  let closed;
  const closing = new Promise((resolve) => {
    closed = resolve;
  });
  const connection = await socket.open({
    endpoint: "/events?keep=1&q=old",
    hostname: base_url,
    headers: { Authorization: "test-token" },
    query: { q: "中文 /?", flag: true },
    signal: controller.signal,
    onMessage(data) {
      if (receive) {
        const done = receive;
        receive = null;
        done(data);
      } else messages.push(data);
    },
    onClose: closed,
    onError(error) {
      throw error;
    },
  });
  check(
    !connection.error,
    "WebSocket handshake succeeds: " + connection.error?.message,
  );
  const welcome = await next_message();
  check(
    welcome.authorization === "test-token" && welcome.protocol === "events.v1",
    "WS headers and subprotocol arrive",
  );
  check(
    welcome.url.includes("keep=1") &&
      welcome.url.includes("flag=true") &&
      !welcome.url.includes("old"),
    "WS query replaces existing keys",
  );
  check(
    !(await connection.data.send({ value: "中文" }))?.error,
    "WS JSON send succeeds",
  );
  check((await next_message()).value === "中文", "WS JSON round-trip succeeds");
  check(
    !(await connection.data.send(new Uint8Array([0, 128, 255])))?.error,
    "WS binary send succeeds",
  );
  const binary = new Uint8Array(await next_message());
  check(
    binary.length === 3 &&
      binary[0] === 0 &&
      binary[1] === 128 &&
      binary[2] === 255,
    "WS binary round-trip succeeds",
  );
  controller.abort();
  check((await closing).code === 1000, "Abort closes WS");
  check(
    !!(await connection.data.send("late"))?.error,
    "Closed sockets reject sends",
  );

  let server_closed;
  const server_closing = new Promise((resolve) => {
    server_closed = resolve;
  });
  const remote = await socket.open({
    endpoint: base_url + "/remote",
    hostname: "",
    headers: {},
    signal: new AbortController().signal,
    onMessage() {},
    onError(error) {
      throw error;
    },
    onClose: server_closed,
  });
  check(!remote.error, "Second WS opens");
  await remote.data.send("server-close");
  const remote_close = await server_closing;
  check(
    remote_close.code === 1001 && remote_close.reason === "bye",
    "Server close code and reason arrive",
  );
  const rejected = await socket.open({
    endpoint: base_url + "/reject",
    hostname: "",
    headers: {},
    signal: new AbortController().signal,
    onMessage() {},
    onError() {},
    onClose() {},
  });
  check(!!rejected.error, "Failed WS handshakes settle");

  const channel = new ChannelCore("/channel", {
    client: socket,
    hostname: base_url,
    reconnect: { enabled: false },
  });
  check(
    !(await channel.connect()).error,
    "ChannelCore works with the native AbortController",
  );
  await channel.close();
}

__nativeBridge_render({
  type: "view",
  attrs: { n: "provider-test-root" },
  style: {},
  children: [],
});

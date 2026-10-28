import { render } from "@timeless/timeless-macos";
import { RpcApplicationModel } from "./src/rpc-model.js";
import { RpcApplicationView } from "./src/rpc-view.js";

const model = RpcApplicationModel({
  backend: import.meta.env.VITE_RPC_BACKEND,
});
globalThis.__timelessDispose = () => model.destroy();
render(RpcApplicationView(model));
model.load();

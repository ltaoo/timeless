import { render } from "@timeless/timeless-dom";
import { createApplication } from "./src/application.js";
import * as data from "./src/data.js";

const { app, model, view } = createApplication(data);
globalThis.__timelessDispose = () => {
  model.destroy();
  app.destroy();
};
window.addEventListener("pagehide", globalThis.__timelessDispose);
render(view, document.getElementById("root"));

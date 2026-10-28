import { render } from "@timeless/timeless-windows";
import { createApplication } from "./src/application.js";
import * as data from "./src/data.js";

const { app, model, view } = createApplication(data);
globalThis.__timelessDispose = () => {
  model.destroy();
  app.destroy();
};
render(view);

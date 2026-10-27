import { render } from "@timeless/timeless-windows";
import { ApplicationModel } from "./src/model.js";
import { ApplicationView } from "./src/view.js";

render(ApplicationView(ApplicationModel()));

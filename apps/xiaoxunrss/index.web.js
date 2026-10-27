import { render } from "@timeless/timeless-dom";
import { ApplicationModel } from "./src/model.js";
import { ApplicationView } from "./src/view.js";

render(ApplicationView(ApplicationModel()), document.getElementById("root"));

import { render } from "@timeless/timeless-macos";
import { ApplicationModel } from "./src/model.js";
import { ApplicationView } from "./src/view.js";

render(ApplicationView(ApplicationModel()));

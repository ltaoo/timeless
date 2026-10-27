import { render } from "@timeless/timeless-dom";
import { ApplicationModel } from "../src/model.js";
import { ApplicationView } from "../src/view.js";
import { readerFixture } from "./reader-fixture.js";

globalThis.readerFixtureModel = ApplicationModel(readerFixture());
render(
  ApplicationView(globalThis.readerFixtureModel),
  document.getElementById("root"),
);

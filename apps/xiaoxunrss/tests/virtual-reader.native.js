import { render } from "@timeless/timeless-macos";
import { ApplicationModel } from "../src/model.js";
import { ApplicationView } from "../src/view.js";
import { readerFixture } from "./reader-fixture.js";

globalThis.readerFixtureModel = ApplicationModel(readerFixture());
render(ApplicationView(globalThis.readerFixtureModel));

import { render } from "@timeless/timeless-macos";
import "virtual:timeless-web-styles";
import { SimplePageModel } from "./src/examples/simple/model.js";
import { SimplePageView } from "./src/examples/simple/view.js";
import { ProviderExamplesModel } from "./src/examples/simple/pages/provider-model.js";

render(
  SimplePageView(
    SimplePageModel({
      providers: ProviderExamplesModel(),
      initialDark: globalThis.__nativeBridge_prefersDarkMode?.() ?? false,
      onThemeChange: (dark) => globalThis.__nativeBridge_setDarkMode?.(dark),
    }),
  ),
);

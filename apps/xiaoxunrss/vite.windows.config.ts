import { defineConfig } from "vite";
import { nativeConfig } from "./vite.macos.config";

export default defineConfig((environment) =>
  nativeConfig(environment, "windows"),
);

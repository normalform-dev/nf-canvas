import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { boardApi } from "./server/api";
import { appDir, board, builtInWidgets, home, prepareHome, userWidgets } from "./server/home";

prepareHome();
const port = Number(process.env.NF_CANVAS_PORT ?? 5199);

// Your widgets live outside the app, so a package they import (react, echarts, d3 once installed) is looked up from
// the app instead of from ~/.nf-canvas, which has no node_modules.
function resolveFromApp(): Plugin {
  const entry = join(appDir, "src", "main.tsx");
  return {
    name: "nf-canvas-widget-packages",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer?.startsWith(userWidgets) || /^[./\0]/.test(source) || source.startsWith("nf-canvas/")) return null;
      return this.resolve(source, entry, { ...options, skipSelf: true });
    },
  };
}

// Bound to 127.0.0.1 only: the board holds database rows, so it is never served to the network.
export default defineConfig({
  root: appDir,
  plugins: [react(), resolveFromApp(), boardApi(board, [builtInWidgets, userWidgets])],
  resolve: {
    alias: { "nf-canvas/sdk": join(appDir, "src", "sdk.tsx"), "@user-widgets": userWidgets },
    dedupe: ["react", "react-dom", "echarts"],
  },
  // Each port keeps its own dependency cache, so two canvases (say, a scratch board on another port) never invalidate
  // each other's modules.
  cacheDir: join(appDir, "node_modules", `.vite-${port}`),
  server: {
    host: "127.0.0.1",
    port,
    strictPort: true,
    // A widget file with a syntax error shows its error on its own widget, so Vite's full-page overlay stays off.
    hmr: { overlay: false },
    fs: { allow: [appDir, home] },
  },
  preview: { host: "127.0.0.1", port, strictPort: true },
});

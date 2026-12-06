// Where nf canvas keeps your things. The app can be installed anywhere and upgraded freely, because nothing of yours
// lives inside it: the board and your custom widgets live in one home folder, ~/.nf-canvas unless NF_CANVAS_HOME
// names another. The command line (bin/nf-canvas.mjs) finds the same folder by the same rule.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const appDir = fileURLToPath(new URL("..", import.meta.url));
export const home = process.env.NF_CANVAS_HOME ?? join(homedir(), ".nf-canvas");
/** Your custom widgets. Widgets that ship with the app sit in <app>/widgets; one of yours with the same name wins. */
export const userWidgets = join(home, "widgets");
export const builtInWidgets = join(appDir, "widgets");
export const board = process.env.NF_CANVAS_BOARD ?? join(home, "board.json");

/** Creates the home folder, moves a board from before the home folder existed, and writes a tsconfig for widgets. */
export function prepareHome() {
  mkdirSync(userWidgets, { recursive: true });
  // Earlier versions kept the board in <app>/data/board.json. Copy it once; the old file stays as a backup.
  const legacy = join(appDir, "data", "board.json");
  // Only the default home takes it, so a second home (NF_CANVAS_HOME) starts empty.
  if (!process.env.NF_CANVAS_HOME && !process.env.NF_CANVAS_BOARD && !existsSync(board) && existsSync(legacy)) copyFileSync(legacy, board);
  // Lets nf-canvas check, and any editor, type-check your widgets against the app's SDK and packages.
  const tsconfig = {
    compilerOptions: {
      target: "ES2022", lib: ["ES2023", "DOM", "DOM.Iterable"], module: "ESNext", moduleResolution: "bundler",
      jsx: "react-jsx", strict: true, noEmit: true, skipLibCheck: true, isolatedModules: true,
      types: [],
      paths: {
        "nf-canvas/sdk": [join(appDir, "src", "sdk.tsx")],
        // Type packages first, so react resolves to @types/react rather than its untyped JavaScript.
        "*": [join(appDir, "node_modules", "@types", "*"), join(appDir, "node_modules", "*")],
      },
    },
    // vite/client declares import.meta.glob and CSS imports; it is named by path because this folder has no packages.
    include: ["widgets", join(appDir, "node_modules", "vite", "client.d.ts")],
  };
  writeFileSync(join(home, "tsconfig.json"), JSON.stringify(tsconfig, null, 2) + "\n");
}

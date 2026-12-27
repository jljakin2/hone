// Lets Node run the app's TypeScript as it is: "@/x" is src/x, and an import may leave ".ts" off.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = new URL("../src/", import.meta.url);

// The format is said here because the app's package.json does not call its files modules.
const asTypeScript = (found) => (/\.ts$/.test(found.url) && !found.url.includes("/node_modules/") ? { ...found, format: "module-typescript" } : found);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const local = specifier.startsWith("@/") || specifier.startsWith(".");
    if (!local || /\.(?:m?[jt]s|json)$/.test(specifier)) return asTypeScript(nextResolve(specifier, context));
    const base = fileURLToPath(specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : new URL(specifier, context.parentURL));
    const file = [".ts", ".tsx", "/index.ts"].map((end) => base + end).find((one) => existsSync(one));
    return file ? asTypeScript(nextResolve(pathToFileURL(file).href, context)) : nextResolve(specifier, context);
  },
});

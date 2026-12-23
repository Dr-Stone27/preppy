// Lets `node --test` run the app's own TypeScript: "@/" paths, extensionless imports and JSON, with nothing to install.
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve as join } from "node:path";

const src = join(dirname(fileURLToPath(import.meta.url)), "../src");
registerHooks({
  resolve(spec, ctx, next) {
    const base = spec.startsWith("@/") ? join(src, spec.slice(2)) : spec.startsWith(".") && ctx.parentURL ? join(dirname(fileURLToPath(ctx.parentURL)), spec) : null;
    if (base) for (const ext of ["", ".ts", ".tsx"]) if (/\.\w+$/.test(base + ext) && existsSync(base + ext)) return { url: pathToFileURL(base + ext).href, shortCircuit: true };
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url.endsWith(".json")) return { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")}`, shortCircuit: true };
    return next(url, ctx);
  },
});

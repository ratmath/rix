import { describe, expect, test } from "bun:test";
import path from "node:path";

const rixRoot = path.resolve(import.meta.dir, "../..");

describe("standalone package", () => {
  test("declares compatible dependencies and portable package workers", async () => {
    const manifest = await Bun.file(path.join(rixRoot, "package.json")).json();
    expect(manifest.name).toBe("@ratmath/rix");
    expect(manifest.dependencies["@ratmath/core"]).toBe("^0.12.0");
    expect(manifest.engines).toEqual({ node: ">=22", bun: ">=1.4.2" });

    const worker = await Bun.file(path.join(rixRoot, "bin/rix-worker.js")).text();
    const languageServer = await Bun.file(path.join(rixRoot, "bin/rix-language-server.js")).text();
    expect(worker.startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(languageServer.startsWith("#!/usr/bin/env node\n")).toBe(true);

    const core = await import("@ratmath/core");
    for (const required of [
      "NumeralSystem",
      "CertifiedApproximation",
      "Relation",
      "parseCertifiedApproximation",
      "possibleRelations",
    ]) {
      expect(required in core, `@ratmath/core must export ${required}`).toBe(true);
    }

    const api = await import("@ratmath/rix");
    expect(typeof api.parse).toBe("function");
    expect(typeof api.parseAndEvaluate).toBe("function");
  });

  test("packs the complete runtime closure without development trees", () => {
    const result = Bun.spawnSync({
      cmd: ["npm", "pack", "--dry-run", "--json", "--ignore-scripts"],
      cwd: rixRoot,
      env: {
        ...process.env,
        npm_config_cache: path.join(rixRoot, "tmp", "npm-cache"),
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const stderr = result.stderr.toString();
    expect(result.exitCode, stderr).toBe(0);

    const [report] = JSON.parse(result.stdout.toString());
    const packed = new Set(report.files.map(({ path: file }) => file));
    for (const required of [
      "README.md",
      "LICENSE",
      "package.json",
      "bin/rix.js",
      "bin/rix-language-server.js",
      "bin/rix-worker.js",
      "examples/plugins/example-array-js/array-js.plugin.rix.js",
      "examples/capstones/certified-exploration.rix",
      "examples/capstones/async-cancellation.mjs",
      "explorations/numerics/lipschitz-midpoint.rix",
      "explorations/numerics/second-derivative-taylor.rix",
      "explorations/continued-fractions/gosper-arithmetic.rix",
      "examples/plugins/checked-graph-simplification.rix",
      "examples/plugins/circular-function-facts.rix",
      "plugins/bundled.js",
      "plugins/generated/rix-sources.js",
      "bin/generated/live-runtime/rix-page.js",
      "bin/generated/live-runtime/rix-page.css",
      "schemas/calculus-graph-simplification.schema.json",
      "schemas/function-facts.schema.json",
      "schemas/rix.schema.json",
      "src/index.js",
      "styles/output-widgets.css",
    ]) {
      expect(packed.has(required), required).toBe(true);
    }

    for (const developmentPrefix of ["documentation/", "docs/", "editors/", "tests/"]) {
      expect(
        [...packed].some((file) => file.startsWith(developmentPrefix)),
        developmentPrefix,
      ).toBe(false);
    }
    expect([...packed].some((file) => file.startsWith("examples/quadratic/out/")))
      .toBe(false);
    expect([...packed].some((file) => file.startsWith("examples/parser/")))
      .toBe(false);
  });
});

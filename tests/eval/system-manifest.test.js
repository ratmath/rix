import { describe, expect, test } from "bun:test";
import { parse } from "../../src/parser/parser.js";
import { tokenize } from "../../src/parser/tokenizer.js";
import { lower } from "../../src/eval/lower.js";
import { createDefaultSystemContext } from "../../src/eval/evaluator.js";
import { SystemContext } from "../../src/runtime/system-context.js";
import { createSystemLookup } from "../../src/runtime/system-manifest.js";
import { PluginCatalog } from "../../src/runtime/plugin-catalog.js";
import { Context } from "../../src/runtime/context.js";
import { createDefaultRegistry, parseAndEvaluate } from "../../src/eval/evaluator.js";
import { Integer } from "@ratmath/core";

/** A host namespace `.shelf` holding a collection `linalg` with one function. */
function nestedSystem() {
    const systemContext = new SystemContext();
    const linalg = {
        type: "map",
        entries: new Map(),
        _ext: new Map([["DET", { type: "method_builtin", name: "Det", impl: (args) => new Integer(BigInt(args.length - 1)) }]]),
    };
    systemContext.registerValue("shelf", { type: "map", entries: new Map(), _ext: new Map([["linalg", linalg]]) });
    return systemContext;
}


function parseWithSystem(source, systemContext) {
    return parse(tokenize(source), createSystemLookup(systemContext));
}

describe("parser system manifest", () => {
    test("known plugin PascalCase members are callable by adjacency", () => {
        const systemContext = createDefaultSystemContext();
        const ast = parseWithSystem(".draw.Circle 1", systemContext);

        expect(ast[0].type).toBe("ImplicitApplication");
        expect(ast[0].callable.type).toBe("DotAccess");
        expect(ast[0].callable.systemPathInfo.kind).toBe("function");
        expect(lower(ast)[0].fn).toBe("CALL_METHOD");
    });

    test("known lowercase member spelling is rejected before evaluation", () => {
        const systemContext = createDefaultSystemContext();
        expect(() => parseWithSystem(".draw.circle 1", systemContext))
            .toThrow("Unknown system member 'draw.circle'");
    });

    test("a catalog-declared plugin root exposes its members before activation", () => {
        const systemContext = createDefaultSystemContext();
        const ast = parseWithSystem(".plot.Polynomial([1, 0], [-1, 1])", systemContext);
        expect(ast[0].type).toBe("MethodCall");
    });

    test("host plugin objects receive the same typed chained-path checks", () => {
        const systemContext = new SystemContext();
        systemContext.registerValue("plot", {
            type: "map",
            _ext: new Map([["RENDER", {
                type: "method_builtin",
                name: "Render",
                impl: () => null,
            }]]),
        });

        const ast = parseWithSystem(".plot.Render 1", systemContext);
        expect(ast[0].type).toBe("ImplicitApplication");
        expect(() => parseWithSystem(".plot.render 1", systemContext))
            .toThrow("Unknown system member 'plot.render'");
    });

    test("Core and Host management methods use their declared spelling", () => {
        const systemContext = createDefaultSystemContext();
        expect(parseWithSystem('.Core.Register("Thing", (x) -> x)', systemContext)[0].type).toBe("MethodCall");
        expect(() => parseWithSystem('.Core.register("Thing", (x) -> x)', systemContext))
            .toThrow("Unknown system member 'Core.register'");
    });

    test("a collection inside a system object is a system object too", () => {
        const systemContext = nestedSystem();
        const ast = parseWithSystem(".shelf.linalg.Det 1", systemContext);
        expect(ast[0].type).toBe("ImplicitApplication");
        expect(ast[0].callable.systemPathInfo.kind).toBe("function");
        expect(() => parseWithSystem(".shelf.linalg.det 1", systemContext))
            .toThrow("Unknown system member 'linalg.det'");
        expect(() => parseWithSystem(".shelf.linalg.Det.More", systemContext))
            .toThrow("System function 'Det' has no members");
    });

    test("a nested path evaluates, directly and through a variable", () => {
        const options = { context: new Context(), registry: createDefaultRegistry(), systemContext: nestedSystem() };
        expect(parseAndEvaluate(".shelf.linalg.Det(7, 8)", options).value).toBe(2n);
        expect(parseAndEvaluate("L := .shelf.linalg; L.Det(7)", options).value).toBe(1n);
    });

    test("an unloaded plugin's lowercase export leaves its members open", () => {
        const catalog = new PluginCatalog();
        catalog.addMetadata({ id: "nested", description: "A namespace of collections.", kind: "host", mount: "shelf", exports: ["linalg", "Help"] }, { kind: "host" });
        const systemContext = createDefaultSystemContext({ pluginCatalog: catalog });
        expect(parseWithSystem(".shelf.linalg.Det(1)", systemContext)[0].type).toBe("MethodCall");
        expect(parseWithSystem(".shelf.Help()", systemContext)[0].type).toBe("MethodCall");
        expect(() => parseWithSystem(".shelf.Missing()", systemContext)).toThrow("Unknown system member 'shelf.");
    });
});

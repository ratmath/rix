import { expect, test } from "bun:test";
import { Integer } from "@ratmath/core";
import { createRixCelWorkbookHost } from "../src/eval/rixcel-host.js";
import { appendRixCelEvent, createRixCelDocument, createRixCelWorkbookDocument, formatValue } from "../src/index.js";

const workbook = (source) => {
    let document = createRixCelDocument({ id: "host-install", shape: [1, 1] });
    document = appendRixCelEvent(document, { type: "slot:set", index: [1, 1], source, assignmentMode: ":=", view: {} });
    return createRixCelWorkbookDocument([{ document }]);
};
const valueOf = (host) => {
    host.materialize("host-install", [[1, 1]]);
    return formatValue(host.sheet("host-install").get([1, 1]));
};

test("an install hook adds host capabilities; withheld names stay withheld", () => {
    const install = ({ systemContext }) => {
        systemContext.registerHost("twice", { impl: ([value]) => value.multiply(new Integer(2n)), doc: "test capability" });
    };
    const host = createRixCelWorkbookHost(workbook(".twice(21)"), { install });
    expect(valueOf(host)).toBe("42");
    host.dispose();
    expect(() => createRixCelWorkbookHost(workbook(".Plugin.Load(\"float\")"), { install })).toThrow();
});

test("without a hook nothing changes", () => {
    const host = createRixCelWorkbookHost(workbook("1/2 + 1/3"));
    expect(valueOf(host)).toBe("5/6");
    host.dispose();
});

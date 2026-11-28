/**
 * Parser-facing view of a SystemContext.
 *
 * The evaluator remains the authority for capability dispatch. This manifest
 * records only declarations known before evaluation: root capability kinds and
 * explicitly installed members of system object values. It lets the parser
 * apply RiX's casing/callability convention to a known path while leaving
 * dynamically-created host plugin paths open.
 */

import { normalizeCapabilityName } from "./system-context.js";
import { getBuiltinProto } from "./methods.js";

/** How deep a path such as `.shelf.linalg.Det` may go through nested system objects. */
const MAX_MEMBER_DEPTH = 4;

/** Marks a member whose own members are not known yet: an unloaded plugin's collection. */
export const OPEN_MEMBERS = "open";

function memberDescriptor(name, value, depth = 0) {
    const callableKinds = new Set([
        "method_builtin",
        "lambda",
        "function",
        "multifunction",
        "partial",
        "sysref",
    ]);
    return {
        kind: callableKinds.has(value?.type) ? "function" : "value",
        displayName: value?.name || name,
        // A map held as a member is a system object in its own right, so
        // `.shelf.linalg.Det(A)` is checked the same way as `.linalg.Det(A)`.
        members: value?.type !== "map" ? null
            : value.openSystemMembers === true ? OPEN_MEMBERS
            : depth < MAX_MEMBER_DEPTH ? valueMembers(value, depth + 1) : OPEN_MEMBERS,
    };
}

function valueMembers(value, depth = 0) {
    const extension = value?._ext instanceof Map ? value._ext : new Map();
    const prototype = getBuiltinProto(value)?.entries instanceof Map
        ? getBuiltinProto(value).entries
        : new Map();
    if (extension.size === 0 && prototype.size === 0) return null;
    const members = new Map();
    for (const [name, member] of [...prototype, ...extension]) {
        // Internal metadata such as `_mutable` is not a public system member.
        if (String(name).startsWith("_")) continue;
        const descriptor = memberDescriptor(name, member, depth);
        members.set(normalizeCapabilityName(descriptor.displayName), descriptor);
    }
    return members;
}

function rootDescriptor(entry) {
    // Callable objects (such as a host package root) retain kind "function"
    // while supplying a value whose public methods can be statically known.
    const value = entry.value;
    return {
        kind: entry.kind,
        displayName: entry.displayName,
        members: valueMembers(value),
    };
}

/**
 * Build a manifest from the current system context. Arbitrary map keys are
 * intentionally excluded: dotted access is method/meta access, while map data
 * continues to use bracket/key syntax.
 */
export function createSystemManifest(systemContext) {
    const roots = new Map();
    for (const entry of systemContext?.getAllEntries?.() || []) {
        roots.set(normalizeCapabilityName(entry.displayName), rootDescriptor(entry));
    }

    return {
        resolveRoot(name) {
            return roots.get(normalizeCapabilityName(name)) || null;
        },

        resolveMember(parent, name) {
            if (!parent?.members) return { state: "not-object", parent };
            if (parent.members === OPEN_MEMBERS) return { state: "open", parent };
            const member = parent.members.get(normalizeCapabilityName(name));
            return member ? { state: "resolved", member } : { state: "unknown-member", parent };
        },
    };
}

/** Decorate an existing identifier lookup with system-object path resolution. */
export function createSystemLookup(systemContext, identifierLookup = () => ({ type: "identifier" })) {
    const manifest = createSystemManifest(systemContext);
    const lookup = (name) => identifierLookup(name);
    lookup.resolveSystemRoot = (name) => manifest.resolveRoot(name);
    lookup.resolveSystemMember = (parent, name) => manifest.resolveMember(parent, name);
    return lookup;
}

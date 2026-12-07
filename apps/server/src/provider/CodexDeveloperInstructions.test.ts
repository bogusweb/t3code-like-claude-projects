import * as NodeAssert from "node:assert/strict";
import { describe, it } from "vite-plus/test";

import {
  buildCodexAdditionalContext,
  buildCodexProjectContext,
  CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES,
} from "./CodexDeveloperInstructions.ts";

describe("buildCodexAdditionalContext", () => {
  describe.each([
    { model: "custom-model", modelName: "Custom 🦊 Model", reasoningEffort: "xhigh" },
  ])("with runtime $model", (runtime) => {
    it.each([{ browser: true, device: true }])(
      "keeps every entry within Codex's per-entry cap with tools %j",
      (availability) => {
        const context = buildCodexAdditionalContext(runtime, availability);

        for (const [key, entry] of Object.entries(context)) {
          // Codex counts ceil(UTF-8 bytes / 4) tokens, excluding keys and wrappers.
          const bytes = Buffer.byteLength(entry.value, "utf8");
          const limit = CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES;
          NodeAssert.ok(
            bytes <= limit,
            `${key}: ${bytes} UTF-8 bytes exceeds Codex's ${limit}-byte per-entry cap by ${bytes - limit} bytes; split the instructions into separate entries to avoid silent truncation`,
          );
        }
      },
    );
  });
});

describe("buildCodexProjectContext", () => {
  it("splits long project instructions into ordered entries under Codex's cap", () => {
    NodeAssert.equal(buildCodexProjectContext({}), undefined);
    const instructions = "Gałęzie twórz od develop. 🦊\n".repeat(600);
    const entries = Object.entries(
      buildCodexProjectContext({ project: { home: "/state/projects/p1", instructions } }) ?? {},
    );
    NodeAssert.ok(entries.length > 1);
    NodeAssert.deepEqual(
      entries.map(([key]) => key),
      entries.map((_, index) => `t3_project_instructions_${String(index + 1).padStart(2, "0")}`),
    );
    for (const [, entry] of entries) {
      NodeAssert.ok(
        new TextEncoder().encode(entry.value).length <= CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES,
      );
    }
    const joined = entries.map(([, entry]) => entry.value).join("");
    NodeAssert.ok(joined.includes(instructions));
    NodeAssert.ok(joined.endsWith("</project_context>"));
  });
});

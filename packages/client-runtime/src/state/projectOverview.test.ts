import { describe, expect, it } from "vite-plus/test";

import {
  buildProjectOverviewGroups,
  resolveProjectOverviewGroup,
  type ProjectOverviewGroup,
  type ProjectOverviewGroupInput,
} from "./projectOverview.ts";

const openPr = { state: "open", reviewDecision: "review-required" } as const;
const approvedPr = { state: "open", reviewDecision: "approved" } as const;

describe("resolveProjectOverviewGroup", () => {
  const rows: ReadonlyArray<[string, ProjectOverviewGroupInput, ProjectOverviewGroup]> = [
    ["settled", { status: "ready", settled: true, pullRequest: null }, "resolved"],
    ["approval", { status: "approval", settled: false, pullRequest: null }, "waiting-on-you"],
    ["running turn", { status: "working", settled: false, pullRequest: null }, "working"],
    ["open PR", { status: "ready", settled: false, pullRequest: openPr }, "ready-for-review"],
    ["approved PR", { status: "ready", settled: false, pullRequest: approvedPr }, "landing"],
    ["no PR", { status: "ready", settled: false, pullRequest: null }, "idle"],
    [
      "merged PR",
      {
        status: "ready",
        settled: false,
        pullRequest: { state: "merged", reviewDecision: "approved" },
      },
      "idle",
    ],
    [
      "failure with open PR",
      { status: "failed", settled: false, pullRequest: openPr },
      "waiting-on-you",
    ],
    [
      "approved PR, turn running",
      { status: "working", settled: false, pullRequest: approvedPr },
      "working",
    ],
    ["settled while waiting", { status: "input", settled: true, pullRequest: null }, "resolved"],
  ];

  it.each(rows)("%s", (_name, input, expected) => {
    expect(resolveProjectOverviewGroup(input)).toBe(expected);
  });
});

describe("buildProjectOverviewGroups", () => {
  const thread = (id: string, at: string, subagent = false) => ({
    id,
    lineage: { relationshipToParent: subagent ? ("subagent" as const) : null },
    latestUserMessageAt: at,
    latestRun: null,
    updatedAt: at,
  });

  it("orders groups and threads, and leaves out subagents and the coordinator", () => {
    const threads = [
      thread("old-idle", "2026-01-01T00:00:00.000Z"),
      thread("new-idle", "2026-01-03T00:00:00.000Z"),
      thread("waiting", "2026-01-02T00:00:00.000Z"),
      thread("child", "2026-01-04T00:00:00.000Z", true),
      thread("coordinator", "2026-01-05T00:00:00.000Z"),
    ];
    const groups = buildProjectOverviewGroups(
      threads,
      (entry) => (entry.id === "waiting" ? "waiting-on-you" : "idle"),
      { isCoordinator: (entry) => entry.id === "coordinator" },
    );
    expect(groups.map(({ group, threads }) => [group, threads.map((entry) => entry.id)])).toEqual([
      ["waiting-on-you", ["waiting"]],
      ["idle", ["new-idle", "old-idle"]],
    ]);
  });
});

import type { PullRequestReviewDecision, PullRequestState } from "@t3tools/contracts";

import type { EnvironmentThreadShell } from "./models.ts";
import type { ThreadListStatus } from "./threadStatus.ts";
import { resolveThreadActivityTimestamp, toSortableTimestamp } from "./threadSort.ts";

export type ProjectOverviewGroup =
  | "waiting-on-you"
  | "working"
  | "ready-for-review"
  | "landing"
  | "idle"
  | "resolved";

/** Display order. Classification order differs; see `resolveProjectOverviewGroup`. */
const PROJECT_OVERVIEW_GROUPS: ReadonlyArray<ProjectOverviewGroup> = [
  "waiting-on-you",
  "working",
  "ready-for-review",
  "landing",
  "idle",
  "resolved",
];

export interface ProjectOverviewGroupInput {
  /** From `resolveThreadListRowStatus`. */
  readonly status: ThreadListStatus;
  readonly settled: boolean;
  /** Snapshot of the thread's current pull request, if it has one. */
  readonly pullRequest: {
    readonly state: PullRequestState;
    readonly reviewDecision?: PullRequestReviewDecision | null | undefined;
  } | null;
}

const WAITING_ON_YOU_STATUSES: ReadonlySet<ThreadListStatus> = new Set([
  "approval",
  "input",
  "request",
  "failed",
  "limited",
]);
const WORKING_STATUSES: ReadonlySet<ThreadListStatus> = new Set([
  "preparing",
  "working",
  "waiting",
]);

/** First match wins: Resolved, Waiting on you, Working, Landing, Ready for review, Idle. */
export function resolveProjectOverviewGroup(
  input: ProjectOverviewGroupInput,
): ProjectOverviewGroup {
  if (input.settled) return "resolved";
  if (WAITING_ON_YOU_STATUSES.has(input.status)) return "waiting-on-you";
  if (WORKING_STATUSES.has(input.status)) return "working";
  if (input.pullRequest?.state !== "open") return "idle";
  return input.pullRequest.reviewDecision === "approved" ? "landing" : "ready-for-review";
}

export interface ProjectOverviewThreadGroup<T> {
  readonly group: ProjectOverviewGroup;
  readonly threads: ReadonlyArray<T>;
}

type ProjectOverviewThread = Pick<
  EnvironmentThreadShell,
  "latestUserMessageAt" | "latestRun" | "updatedAt"
> & {
  readonly id: string;
  readonly lineage: Pick<EnvironmentThreadShell["lineage"], "relationshipToParent">;
};

/**
 * Non-empty groups in display order, each newest activity first. Subagents and the project
 * coordinator are not project threads, so they stay out.
 */
export function buildProjectOverviewGroups<T extends ProjectOverviewThread>(
  threads: ReadonlyArray<T>,
  groupOf: (thread: T) => ProjectOverviewGroup,
  options: { readonly isCoordinator?: (thread: T) => boolean } = {},
): ReadonlyArray<ProjectOverviewThreadGroup<T>> {
  const byGroup = new Map<ProjectOverviewGroup, Array<{ thread: T; activityMs: number }>>();
  for (const thread of threads) {
    if (thread.lineage.relationshipToParent === "subagent") continue;
    if (options.isCoordinator?.(thread)) continue;
    const group = groupOf(thread);
    const entries = byGroup.get(group) ?? [];
    entries.push({
      thread,
      activityMs: toSortableTimestamp(resolveThreadActivityTimestamp(thread) ?? undefined) ?? 0,
    });
    byGroup.set(group, entries);
  }
  return PROJECT_OVERVIEW_GROUPS.flatMap((group) => {
    const entries = byGroup.get(group);
    if (!entries) return [];
    entries.sort(
      (left, right) =>
        right.activityMs - left.activityMs ||
        (left.thread.id < right.thread.id ? -1 : left.thread.id > right.thread.id ? 1 : 0),
    );
    return [{ group, threads: entries.map(({ thread }) => thread) }];
  });
}

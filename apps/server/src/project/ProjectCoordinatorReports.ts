import { CommandId, MessageId, type MilestoneEvent } from "@t3tools/contracts";
import { reportLabel } from "@t3tools/provider-core/server/notification";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { visibleThreadPullRequests } from "@t3tools/shared/threadPullRequests";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as MilestoneHub from "../milestones/MilestoneHub.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import { forkParked } from "../serverActivation.ts";

const RESULT_MAX_LENGTH = 600;

type Report = Extract<MilestoneEvent, { type: "thread.run_settled" | "thread.needs_input" }>;

/**
 * Tells a project's coordinator when one of the project's agent-created threads ends a turn or
 * asks the user something. Reports queue behind the coordinator's running turn through the engine,
 * so a busy coordinator reads them after it; milestones are not durable, so reports lost to a
 * restart are not replayed.
 */
export class ProjectCoordinatorReports extends Context.Service<
  ProjectCoordinatorReports,
  {
    readonly start: () => Effect.Effect<void, never, Scope.Scope>;
    readonly handle: (event: MilestoneEvent) => Effect.Effect<void>;
  }
>()("t3/project/ProjectCoordinatorReports") {}

const make = Effect.gen(function* () {
  const hub = yield* MilestoneHub.MilestoneHub;
  const engine = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const projects = yield* ProjectStore.ProjectStoreV2;
  const environment = yield* ServerEnvironment.ServerEnvironmentIdentity;

  const describe = Effect.fnUntraced(function* (event: Report) {
    const threadId = event.threadId!;
    if (event.type === "thread.needs_input") {
      return event.kind === "approval"
        ? "is waiting for the user to approve an action."
        : `asked the user a question and is waiting. Read it with t3_pending_request action read, threadId ${threadId}, requestId ${event.requestId}.`;
    }
    const { messages } = yield* projections.getThreadRecords(threadId, ["messages"], {
      messageRoles: ["assistant"],
      messageRunIds: [event.runId],
    });
    const last = messages.findLast((message) => message.text.trim() !== "");
    const result = reportLabel(last?.text.trim().slice(0, RESULT_MAX_LENGTH));
    return `ended its turn: ${event.outcome}.${result === undefined ? "" : ` Last message: ${result}`}`;
  });

  const handle: ProjectCoordinatorReports["Service"]["handle"] = Effect.fnUntraced(
    function* (event) {
      if (event.type !== "thread.run_settled" && event.type !== "thread.needs_input") return;
      if (event.projectId === null || event.threadId === null || event.isSubagentChild) return;
      const project = Option.getOrUndefined(yield* projects.get(event.projectId));
      const coordinatorThreadId = project?.coordinatorThreadId;
      if (coordinatorThreadId == null || coordinatorThreadId === event.threadId) return;
      const { thread } = yield* projections.getThreadRecords(event.threadId, []);
      if (thread.createdBy !== "agent" || thread.projectId !== event.projectId) return;

      const link = formatThreadLink(
        { environmentId: yield* environment.getEnvironmentId, threadId: thread.id },
        thread.title,
      );
      const pullRequests = visibleThreadPullRequests(thread.pullRequests ?? []).map(
        (pr) => `${pr.url} (${pr.snapshot?.state ?? "unknown"})`,
      );
      const text = [
        `Automatic report from T3 Code, not from the user: thread ${link} ${yield* describe(event)}`,
        ...(pullRequests.length === 0 ? [] : [`Pull requests: ${pullRequests.join(", ")}`]),
      ].join("\n");
      yield* engine.dispatch({
        type: "message.dispatch",
        commandId: CommandId.make(`server:coordinator-report:${event.id}`),
        threadId: coordinatorThreadId,
        messageId: MessageId.make(`message:coordinator-report:${event.id}`),
        text,
        notification: {
          source: { kind: "system" },
          outcome: event.type === "thread.run_settled" ? "completed" : "updated",
          summary: `${reportLabel(thread.title) ?? "A thread"} ${event.type === "thread.run_settled" ? "ended a turn" : "needs input"}`,
        },
        attachments: [],
        dispatchMode: { type: "queue_after_active" },
        createdBy: "agent",
        creationSource: "server",
      });
    },
    (effect, event) =>
      effect.pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("reporting to the project coordinator failed", {
            threadId: event.threadId,
            cause,
          }),
        ),
      ),
  );

  const start: ProjectCoordinatorReports["Service"]["start"] = Effect.fn(
    "ProjectCoordinatorReports.start",
  )(function* () {
    yield* forkParked(
      Effect.gen(function* () {
        const events = yield* hub.subscribe({
          types: ["thread.run_settled", "thread.needs_input"],
        });
        yield* Stream.runForEach(events, handle);
      }).pipe(
        Effect.scoped,
        Effect.catchCause((cause) =>
          Effect.logWarning("project coordinator report stream failed", { cause }),
        ),
      ),
    );
  });

  return ProjectCoordinatorReports.of({ start, handle });
});

export const layer = Layer.effect(ProjectCoordinatorReports, make);

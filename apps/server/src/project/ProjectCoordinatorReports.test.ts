import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EnvironmentId,
  EventId,
  MessageId,
  type MilestoneEvent,
  MilestoneId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as MilestoneHub from "../milestones/MilestoneHub.ts";
import { CodexProviderCapabilitiesV2 } from "../orchestration-v2/Adapters/CodexAdapterV2.ts";
import * as EffectOutbox from "../orchestration-v2/EffectOutbox.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ProviderReplayHarness from "../orchestration-v2/testkit/ProviderReplayHarness.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProjectCoordinatorReports from "./ProjectCoordinatorReports.ts";

const instanceId = ProviderInstanceId.make("codex");
const modelSelection = { instanceId, model: "gpt-5.1-codex" };
const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilitiesV2),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("No provider process needed for reports"),
} as ProviderAdapter.ProviderAdapterV2["Service"];
const layerDatabase = SqlitePersistence.layerMemory;
const layerTest = ProjectCoordinatorReports.layer.pipe(
  Layer.provideMerge(MilestoneHub.layer),
  Layer.provideMerge(
    Layer.succeed(ServerEnvironment.ServerEnvironmentIdentity, {
      getEnvironmentId: Effect.succeed(EnvironmentId.make("environment:reports")),
    }),
  ),
  Layer.provideMerge(ProjectStore.layer.pipe(Layer.provide(layerDatabase))),
  Layer.provideMerge(
    Layer.mergeAll(
      layerDatabase,
      ProjectionStore.layer.pipe(
        Layer.provide(NodeCrypto.layerDigest),
        Layer.provide(layerDatabase),
      ),
      EffectOutbox.layer.pipe(Layer.provide(layerDatabase)),
      ProviderReplayHarness.layerWithRegistry(
        { name: "coordinator-reports" },
        ProviderAdapterRegistry.layerFromAdapters([adapter]),
        { databaseLayer: layerDatabase, runEffectWorker: false },
      ),
    ),
  ),
);

it.effect("reports a member thread's settled turn to the coordinator once, never its own", () =>
  Effect.gen(function* () {
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const projects = yield* ProjectStore.ProjectStoreV2;
    const reports = yield* ProjectCoordinatorReports.ProjectCoordinatorReports;
    const projectId = ProjectId.make("project:reports");
    const coordinatorId = ThreadId.make("thread:reports-coordinator");
    const memberId = ThreadId.make("thread:reports-member");
    const create = (threadId: ThreadId, title: string, createdBy: "user" | "agent") =>
      orchestrator.dispatch({
        type: "thread.create",
        commandId: CommandId.make(`create:${threadId}`),
        threadId,
        projectId,
        title,
        modelSelection,
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        createdBy,
        creationSource: createdBy === "agent" ? "mcp" : "web",
      });
    yield* create(coordinatorId, "Coordinator", "user");
    yield* create(memberId, "Fix the login bug", "agent");
    const at = "2026-03-24T00:00:00.000Z";
    const meta = { commandId: null, causationEventId: null, correlationId: null, metadata: {} };
    const aggregate = { aggregateKind: "project", aggregateId: projectId, occurredAt: at } as const;
    yield* projects.apply({
      ...aggregate,
      ...meta,
      sequence: 1,
      eventId: EventId.make("event:reports-project"),
      type: "project.created",
      payload: {
        projectId,
        title: "Reports",
        workspaceRoot: "/tmp/project-reports",
        defaultModelSelection: null,
        scripts: [],
        createdAt: at,
        updatedAt: at,
      },
    });
    yield* projects.apply({
      ...aggregate,
      ...meta,
      sequence: 2,
      eventId: EventId.make("event:reports-coordinator"),
      type: "project.meta-updated",
      payload: { projectId, coordinatorThreadId: coordinatorId, updatedAt: at },
    });

    const settled = (threadId: ThreadId, runId: string): MilestoneEvent => ({
      id: MilestoneId.make(`thread.run_settled:${runId}`),
      occurredAt: at,
      projectId,
      threadId,
      parentThreadId: null,
      actor: { type: "agent" },
      isSubagentChild: false,
      type: "thread.run_settled",
      runId: runId as never,
      outcome: "completed",
    });
    const coordinatorMessages = Effect.map(
      projections.getThreadRecords(coordinatorId, ["messages"]),
      ({ messages }) =>
        messages.filter((message) => message.id.startsWith("message:coordinator-report:")),
    );

    yield* reports.handle(settled(coordinatorId, "run:coordinator"));
    assert.lengthOf(yield* coordinatorMessages, 0);

    yield* reports.handle(settled(memberId, "run:member"));
    yield* reports.handle(settled(memberId, "run:member"));
    const delivered = yield* coordinatorMessages;
    assert.lengthOf(delivered, 1);
    assert.include(delivered[0]!.text, "Automatic report from T3 Code");
    assert.include(delivered[0]!.text, "Fix the login bug");
    assert.include(delivered[0]!.text, "completed");
    assert.equal(
      delivered[0]!.id,
      MessageId.make("message:coordinator-report:thread.run_settled:run:member"),
    );

    // A turn that settled while no milestone reached the service, as across a restart.
    yield* orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make("start:reports-member"),
      threadId: memberId,
      messageId: MessageId.make("message:reports-member"),
      text: "Fix it",
      attachments: [],
      dispatchMode: { type: "start_immediately" },
      createdBy: "agent",
      creationSource: "mcp",
    });
    const run = (yield* projections.getThreadRecords(memberId, ["runs"])).runs[0]!;
    const now = yield* DateTime.now;
    yield* projections.apply({
      id: EventId.make("event:reports-member-done"),
      threadId: memberId,
      occurredAt: now,
      type: "run.updated",
      runId: run.id,
      payload: { ...run, status: "completed", startedAt: now, completedAt: now },
    });
    yield* reports.recover();
    yield* reports.recover();
    const recovered = yield* coordinatorMessages;
    assert.lengthOf(recovered, 2);
    assert.equal(
      recovered[1]!.id,
      MessageId.make(`message:coordinator-report:thread.run_settled:${run.id}`),
    );
  }).pipe(Effect.provide(layerTest)),
);

import { expect, it } from "@effect/vitest";
import {
  type ModelSelection,
  type Project,
  ProjectId,
  ProviderInstanceId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ProjectCoordinator from "./ProjectCoordinator.ts";
import * as ProjectService from "./ProjectService.ts";

const projectId = ProjectId.make("project:coordinator");
const modelSelection: ModelSelection = {
  instanceId: ProviderInstanceId.make("codex"),
  model: "gpt-5",
};

it.effect("enable, disable, enable keeps exactly one pinned coordinator", () =>
  Effect.gen(function* () {
    const project = yield* Ref.make<Project>({
      id: projectId,
      title: "Coordinated",
      workspaceRoot: "/work/coordinated",
      defaultModelSelection: modelSelection,
      scripts: [],
      coordinatorThreadId: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      deletedAt: null,
    });
    const launched = yield* Ref.make<ReadonlyArray<ThreadId>>([]);
    const pinned = yield* Ref.make<ReadonlySet<ThreadId>>(new Set());
    const launchedModels = yield* Ref.make<ReadonlyArray<ModelSelection>>([]);

    const layer = ProjectCoordinator.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.mock(ProjectService.ProjectService)({
            getById: () => Ref.get(project).pipe(Effect.map(Option.some)),
            update: (input) =>
              Ref.updateAndGet(project, (current) => ({
                ...current,
                coordinatorThreadId: input.coordinatorThreadId ?? null,
              })),
          }),
          Layer.mock(ThreadLaunchService.ThreadLaunchService)({
            launch: (input) =>
              Ref.update(launched, (ids) => [...ids, input.threadId as ThreadId]).pipe(
                Effect.andThen(Ref.update(launchedModels, (all) => [...all, input.modelSelection])),
                Effect.as({ threadId: input.threadId } as never),
              ),
          }),
          Layer.mock(ThreadManagement.ThreadManagementService)({
            listActiveShellIndex: () => Effect.succeed([]),
            dispatch: (command) =>
              Ref.update(pinned, (ids) => {
                const next = new Set(ids);
                if (command.type === "thread.pin") next.add(command.threadId);
                if (command.type === "thread.unpin") next.delete(command.threadId);
                return next;
              }).pipe(Effect.as({} as never)),
          }),
          ServerSettings.ServerSettingsService.layerTest(),
          Layer.mock(ProviderRegistry.ProviderRegistry)({ getProviders: Effect.succeed([]) }),
        ),
      ),
    );
    const coordinator = yield* ProjectCoordinator.ProjectCoordinator.pipe(Effect.provide(layer));
    const linked = Ref.get(project).pipe(Effect.map((current) => current.coordinatorThreadId));

    const first = yield* coordinator.enable({ projectId });
    expect(first.coordinatorThreadId).toBeTruthy();
    expect((yield* Ref.get(launchedModels))[0]).toEqual(modelSelection);
    expect(yield* Ref.get(pinned)).toEqual(new Set([first.coordinatorThreadId]));

    const again = yield* coordinator.enable({ projectId });
    expect(again.coordinatorThreadId).toBe(first.coordinatorThreadId);
    expect(yield* Ref.get(launched)).toHaveLength(1);

    const disabled = yield* coordinator.disable({ projectId });
    expect(disabled.coordinatorThreadId).toBeNull();
    expect(yield* linked).toBeNull();
    expect(yield* Ref.get(pinned)).toEqual(new Set());

    const second = yield* coordinator.enable({ projectId });
    expect(second.coordinatorThreadId).toBeTruthy();
    expect(second.coordinatorThreadId).not.toBe(first.coordinatorThreadId);
    expect(yield* Ref.get(launched)).toHaveLength(2);
    expect(yield* Ref.get(pinned)).toEqual(new Set([second.coordinatorThreadId]));
  }),
);

import {
  CommandId,
  DEFAULT_MODEL_BY_PROVIDER,
  isProviderAvailable,
  type ModelSelection,
  type Project,
  ProjectCoordinatorError,
  type ProjectId,
  type RuntimeMode,
  type ServerProvider,
  type ServerSettings as ServerSettingsValue,
  ThreadId,
} from "@t3tools/contracts";
import { createModelSelection } from "@t3tools/shared/model";
import { topOfPinnedRunOrderKey } from "@t3tools/shared/pinOrderKey";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";

import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ProjectService from "./ProjectService.ts";

export interface EnableCoordinatorInput {
  readonly projectId: ProjectId;
  /** Defaults to the project's default mode. Ignored when a coordinator already exists. */
  readonly runtimeMode?: RuntimeMode | undefined;
}

/**
 * A project's coordinator: one pinned top-level thread in the project folder whose id the
 * project keeps in `coordinatorThreadId`. Enabling twice yields the same thread; disabling
 * unpins it and keeps it, with its history.
 */
export class ProjectCoordinator extends Context.Service<
  ProjectCoordinator,
  {
    readonly enable: (
      input: EnableCoordinatorInput,
    ) => Effect.Effect<Project, ProjectCoordinatorError>;
    readonly disable: (input: {
      readonly projectId: ProjectId;
    }) => Effect.Effect<Project, ProjectCoordinatorError>;
  }
>()("t3/project/ProjectCoordinator") {}

/** The project's coordinator model setting, else Claude Opus when Claude is usable, else its default model. */
export function resolveCoordinatorModelSelection(input: {
  readonly settings: ServerSettingsValue;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly project: Project;
}): ModelSelection | null {
  const resolved = resolveProjectSettings(input.settings, input.project.id, input.project).settings;
  if (resolved.coordinatorModelSelection) return resolved.coordinatorModelSelection;
  const claude = input.providers.find(
    (provider) =>
      provider.driver === "claudeAgent" &&
      isProviderAvailable(provider) &&
      DEFAULT_MODEL_BY_PROVIDER[provider.driver] !== undefined,
  );
  const opus = claude && DEFAULT_MODEL_BY_PROVIDER[claude.driver];
  return claude && opus
    ? createModelSelection(claude.instanceId, opus)
    : resolved.defaultModelSelection;
}

export const make = Effect.gen(function* () {
  const projects = yield* ProjectService.ProjectService;
  const launches = yield* ThreadLaunchService.ThreadLaunchService;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const registry = yield* ProviderRegistry.ProviderRegistry;
  // Two clicks or calls at once must not start two coordinators.
  const lock = yield* Semaphore.make(1);

  const failure = (projectId: ProjectId, detail: string) =>
    new ProjectCoordinatorError({ projectId, detail });
  const failed = (projectId: ProjectId) => (error: { readonly message: string }) =>
    failure(projectId, error.message);

  const readProject = Effect.fn("ProjectCoordinator.readProject")(function* (projectId: ProjectId) {
    const project = yield* projects.getById(projectId).pipe(Effect.mapError(failed(projectId)));
    return yield* Effect.fromOption(project).pipe(
      Effect.mapError(() => failure(projectId, "The project was not found.")),
    );
  });

  const newCommandId = Effect.fn("ProjectCoordinator.newCommandId")(function* () {
    return CommandId.make(`coordinator:${yield* randomUuidV4}`);
  });

  const pin = Effect.fn("ProjectCoordinator.pin")(function* (threadId: ThreadId) {
    const index = yield* threads.listActiveShellIndex().pipe(Effect.orElseSucceed(() => null));
    const pinnedKeys = (index ?? []).flatMap((entry) =>
      entry.pinnedAt == null ? [] : [entry.pinOrderKey],
    );
    const orderKey = topOfPinnedRunOrderKey(pinnedKeys) ?? undefined;
    yield* threads.dispatch({
      type: "thread.pin",
      commandId: yield* newCommandId(),
      threadId,
      ...(orderKey ? { orderKey } : {}),
    });
  });

  const enable = Effect.fn("ProjectCoordinator.enable")(function* (input: EnableCoordinatorInput) {
    const { projectId } = input;
    const project = yield* readProject(projectId);
    // The store clears a link whose thread is gone, so a set link is a live coordinator.
    if (project.coordinatorThreadId != null) return project;

    const settings = yield* serverSettings.getSettings.pipe(Effect.mapError(failed(projectId)));
    const providers = yield* registry.getProviders;
    const modelSelection = resolveCoordinatorModelSelection({ settings, providers, project });
    if (modelSelection === null)
      return yield* failure(
        projectId,
        "No provider is set up for the coordinator. Set up a provider or pick a coordinator model first.",
      );
    const runtimeMode =
      input.runtimeMode ??
      resolveProjectSettings(settings, project.id, project).settings.defaultRuntimeMode;

    const commandId = yield* newCommandId();
    const threadId = ThreadId.make(commandId);
    yield* launches
      .launch({
        commandId,
        threadId,
        projectId,
        title: "Coordinator",
        titleRenamed: true,
        modelSelection,
        runtimeMode,
        interactionMode: "default",
        workspaceStrategy: { type: "root" },
        createdBy: "system",
        creationSource: "server",
      })
      .pipe(Effect.mapError(failed(projectId)));
    yield* pin(threadId).pipe(Effect.mapError(failed(projectId)));
    return yield* projects
      .update({ projectId, commandId: yield* newCommandId(), coordinatorThreadId: threadId })
      .pipe(Effect.mapError(failed(projectId)));
  });

  const disable = Effect.fn("ProjectCoordinator.disable")(function* (input: {
    readonly projectId: ProjectId;
  }) {
    const { projectId } = input;
    const project = yield* readProject(projectId);
    const threadId = project.coordinatorThreadId;
    if (threadId == null) return project;
    const updated = yield* projects
      .update({ projectId, commandId: yield* newCommandId(), coordinatorThreadId: null })
      .pipe(Effect.mapError(failed(projectId)));
    // Best effort: the link is already gone, and the thread may have been deleted meanwhile.
    yield* threads
      .dispatch({ type: "thread.unpin", commandId: yield* newCommandId(), threadId })
      .pipe(Effect.ignore);
    return updated;
  });

  return ProjectCoordinator.of({
    enable: Effect.fn("ProjectCoordinator.enableLocked")((input: EnableCoordinatorInput) =>
      lock.withPermits(1)(enable(input)),
    ),
    disable: Effect.fn("ProjectCoordinator.disableLocked")(
      (input: { readonly projectId: ProjectId }) => lock.withPermits(1)(disable(input)),
    ),
  });
});

export const layer = Layer.effect(ProjectCoordinator, make);

import { WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { Atom } from "effect/reactivity";

import {
  createAtomCommandScheduler,
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "./runtime.ts";
import type { EnvironmentRegistry } from "../connection/registry.ts";

/** A project's memory notes and files, which agents write and the user can read and prune. */
export function createProjectMemoryEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const commandScheduler = createAtomCommandScheduler();
  const memory = createEnvironmentRpcQueryAtomFamily(runtime, {
    label: "environment-data:project-memory",
    tag: WS_METHODS.projectsListMemory,
  });
  const note = createEnvironmentRpcQueryAtomFamily(runtime, {
    label: "environment-data:project-memory:note",
    tag: WS_METHODS.projectsReadMemoryNote,
  });
  const files = createEnvironmentRpcQueryAtomFamily(runtime, {
    label: "environment-data:project-files",
    tag: WS_METHODS.projectsListFiles,
  });
  return {
    memory,
    note,
    files,
    remove: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:project-memory:remove",
      tag: WS_METHODS.projectsRemoveMemoryNote,
      scheduler: commandScheduler,
      concurrency: {
        mode: "serial" as const,
        key: ({ environmentId, input }) => `${environmentId}:${input.projectId}`,
      },
      onSettled: (target, registry) =>
        Effect.sync(() =>
          registry.refresh(
            memory({
              environmentId: target.environmentId,
              input: { projectId: target.input.projectId },
            }),
          ),
        ),
    }),
  };
}

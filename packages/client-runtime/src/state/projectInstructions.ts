import { WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { Atom } from "effect/reactivity";

import {
  createAtomCommandScheduler,
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "./runtime.ts";
import type { EnvironmentRegistry } from "../connection/registry.ts";

/** A project's instructions, which reach every thread of the project at its next turn. */
export function createProjectInstructionsEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const commandScheduler = createAtomCommandScheduler();
  const instructions = createEnvironmentRpcQueryAtomFamily(runtime, {
    label: "environment-data:project-instructions",
    tag: WS_METHODS.projectsReadInstructions,
  });
  return {
    instructions,
    write: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:project-instructions:write",
      tag: WS_METHODS.projectsWriteInstructions,
      scheduler: commandScheduler,
      concurrency: {
        mode: "serial" as const,
        key: ({ environmentId, input }) => `${environmentId}:${input.projectId}`,
      },
      onSettled: (target, registry) =>
        Effect.sync(() =>
          registry.refresh(
            instructions({
              environmentId: target.environmentId,
              input: { projectId: target.input.projectId },
            }),
          ),
        ),
    }),
  };
}

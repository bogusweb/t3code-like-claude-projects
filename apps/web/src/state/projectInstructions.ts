import { createProjectInstructionsEnvironmentAtoms } from "@t3tools/client-runtime/state/project-instructions";

import { connectionAtomRuntime } from "../connection/runtime";

export const projectInstructionsEnvironment =
  createProjectInstructionsEnvironmentAtoms(connectionAtomRuntime);

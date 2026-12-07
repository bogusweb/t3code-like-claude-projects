import * as Schema from "effect/Schema";

import { ProjectId } from "./baseSchemas.ts";

/** Project instructions reach every thread of the project in full, so they stay short. */
export const PROJECT_INSTRUCTIONS_MAX_LENGTH = 16_000;

export const ProjectInstructionsReadInput = Schema.Struct({
  projectId: ProjectId,
});
export type ProjectInstructionsReadInput = typeof ProjectInstructionsReadInput.Type;

export const ProjectInstructions = Schema.Struct({
  /** Empty when the project has none. */
  text: Schema.String,
  /** The file on disk ran past the limit, as when it was edited by hand; `text` is cut. */
  truncated: Schema.Boolean,
  /** The project home on the environment, where `INSTRUCTIONS.md` lives. */
  home: Schema.String,
});
export type ProjectInstructions = typeof ProjectInstructions.Type;

export const ProjectInstructionsWriteInput = Schema.Struct({
  projectId: ProjectId,
  text: Schema.String.check(Schema.isMaxLength(PROJECT_INSTRUCTIONS_MAX_LENGTH)),
});
export type ProjectInstructionsWriteInput = typeof ProjectInstructionsWriteInput.Type;

export class ProjectContextError extends Schema.TaggedError<ProjectContextError>()(
  "ProjectContextError",
  {
    operation: Schema.Literals(["read", "write", "remove"]),
    detail: Schema.String,
  },
) {
  override get message(): string {
    return this.detail;
  }
}

import * as Schema from "effect/Schema";

import { IsoDateTime, NonNegativeInt, ProjectId } from "./baseSchemas.ts";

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

/** Limits of a project's memory, named in the error that a save past one of them gets. */
export const PROJECT_MEMORY_LIMITS = {
  notes: 200,
  titleLength: 64,
  descriptionLength: 150,
  bodyBytes: 8_192,
} as const;
export type ProjectMemoryLimit = keyof typeof PROJECT_MEMORY_LIMITS;

/** A note's file name without `.md`: lowercase letters, digits and single hyphens. */
export const ProjectMemorySlug = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  Schema.isMaxLength(PROJECT_MEMORY_LIMITS.titleLength),
);

export const ProjectMemoryNoteSummary = Schema.Struct({
  slug: Schema.String,
  title: Schema.String,
  /** One sentence: what the note is about and when to read it. Empty for a note without one. */
  description: Schema.String,
  sizeBytes: NonNegativeInt,
  updatedAt: IsoDateTime,
});
export type ProjectMemoryNoteSummary = typeof ProjectMemoryNoteSummary.Type;

export const ProjectMemoryNote = Schema.Struct({
  ...ProjectMemoryNoteSummary.fields,
  body: Schema.String,
});
export type ProjectMemoryNote = typeof ProjectMemoryNote.Type;

export const ProjectMemoryListInput = Schema.Struct({ projectId: ProjectId });
export type ProjectMemoryListInput = typeof ProjectMemoryListInput.Type;

export const ProjectMemoryList = Schema.Struct({
  notes: Schema.Array(ProjectMemoryNoteSummary),
  /** The folder with the notes and the server-made `MEMORY.md` index. */
  directory: Schema.String,
});
export type ProjectMemoryList = typeof ProjectMemoryList.Type;

export const ProjectMemoryNoteInput = Schema.Struct({
  projectId: ProjectId,
  slug: ProjectMemorySlug,
});
export type ProjectMemoryNoteInput = typeof ProjectMemoryNoteInput.Type;

export const ProjectFile = Schema.Struct({
  /** Path inside the project's `files/` folder, with `/` between folders. */
  path: Schema.String,
  sizeBytes: NonNegativeInt,
  updatedAt: IsoDateTime,
});
export type ProjectFile = typeof ProjectFile.Type;

export const ProjectFileList = Schema.Struct({
  files: Schema.Array(ProjectFile),
  directory: Schema.String,
  /** More files than the list carries. */
  truncated: Schema.Boolean,
});
export type ProjectFileList = typeof ProjectFileList.Type;

export class ProjectContextError extends Schema.TaggedError<ProjectContextError>()(
  "ProjectContextError",
  {
    operation: Schema.Literals(["read", "write", "remove"]),
    detail: Schema.String,
    /** The memory limit a save went past. */
    limit: Schema.optional(
      Schema.Literals(["notes", "titleLength", "descriptionLength", "bodyBytes"]),
    ),
  },
) {
  override get message(): string {
    return this.detail;
  }
}

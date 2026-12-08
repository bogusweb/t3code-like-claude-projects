import {
  PROJECT_INSTRUCTIONS_MAX_LENGTH,
  ProjectContextError,
  type ProjectId,
  type ProjectFile,
  type ProjectFileList,
  type ProjectInstructions,
} from "@t3tools/contracts";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";

const PROJECT_INSTRUCTIONS_FILE_NAME = "INSTRUCTIONS.md";
const PROJECT_MEMORY_FOLDER = "memory";
const PROJECT_FILES_FOLDER = "files";
// Settings lists files to open them, not to browse a dump of thousands.
const PROJECT_FILES_LIST_LIMIT = 500;

/** A file's modification time; the epoch where the file system reports none. */
export const isoTimestamp = (mtime: Option.Option<Date>) =>
  Option.match(mtime, {
    onNone: () => "1970-01-01T00:00:00.000Z",
    onSome: (date) => date.toISOString(),
  });

/** What a thread of the project is given at the start of each turn. */
export interface ProjectRuntimeContext {
  readonly home: string;
  readonly instructions: string;
}

/**
 * A project's home: a folder outside every repository with the project's instructions, memory
 * and files. A thread of the project makes it at its first turn; it goes only with the project record.
 */
export class ProjectHome extends Context.Service<
  ProjectHome,
  {
    readonly pathFor: (projectId: ProjectId) => string;
    readonly readInstructions: (
      projectId: ProjectId,
    ) => Effect.Effect<ProjectInstructions, ProjectContextError>;
    /** Empty text removes the file, so the project's threads get no project instructions again. */
    readonly writeInstructions: (
      projectId: ProjectId,
      text: string,
    ) => Effect.Effect<ProjectInstructions, ProjectContextError>;
    /** Makes the home, so every thread of the project can write its memory and files there. */
    readonly runtimeContext: (
      projectId: ProjectId,
    ) => Effect.Effect<ProjectRuntimeContext, ProjectContextError>;
    readonly remove: (projectId: ProjectId) => Effect.Effect<void, ProjectContextError>;
    /** The home of a project that exists, for an operation on what it holds. */
    readonly resolveHome: (
      projectId: ProjectId,
      operation: ProjectContextError["operation"],
    ) => Effect.Effect<string, ProjectContextError>;
    readonly listFiles: (
      projectId: ProjectId,
    ) => Effect.Effect<ProjectFileList, ProjectContextError>;
  }
>()("t3/project/ProjectHome") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { projectHomesDir } = yield* ServerConfig.ServerConfig;
  const projects = yield* ProjectStore.ProjectStoreV2;

  const pathFor = (projectId: ProjectId) => path.join(projectHomesDir, projectId);

  // An id is one path segment: anything else could name a folder outside the homes.
  const homeOf = (projectId: ProjectId, operation: ProjectContextError["operation"]) =>
    projectId === "" ||
    projectId === "." ||
    projectId === ".." ||
    path.basename(projectId) !== projectId ||
    projectId.includes("/") ||
    projectId.includes("\\")
      ? Effect.fail(new ProjectContextError({ operation, detail: "Invalid project id." }))
      : Effect.succeed(pathFor(projectId));

  const requireProject = (projectId: ProjectId, operation: ProjectContextError["operation"]) =>
    projects.get(projectId).pipe(
      Effect.mapError(
        () => new ProjectContextError({ operation, detail: "Failed to read the project." }),
      ),
      Effect.flatMap(
        Option.match({
          onNone: () =>
            Effect.fail(
              new ProjectContextError({ operation, detail: `Project ${projectId} was not found.` }),
            ),
          onSome: () => Effect.void,
        }),
      ),
    );

  const readInstructionsFile = Effect.fnUntraced(function* (home: string) {
    const filePath = path.join(home, PROJECT_INSTRUCTIONS_FILE_NAME);
    const text = yield* fileSystem.readFileString(filePath).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === "NotFound",
        () => Effect.succeed(""),
      ),
      Effect.mapError(
        () => new ProjectContextError({ operation: "read", detail: `Could not read ${filePath}.` }),
      ),
    );
    // A file edited by hand can run past the limit; it is cut on read, never rejected.
    const truncated = text.length > PROJECT_INSTRUCTIONS_MAX_LENGTH;
    return {
      text: truncated ? text.slice(0, PROJECT_INSTRUCTIONS_MAX_LENGTH) : text,
      truncated,
      home,
    } satisfies ProjectInstructions;
  });

  const readInstructions = Effect.fn("ProjectHome.readInstructions")(function* (
    projectId: ProjectId,
  ) {
    const home = yield* homeOf(projectId, "read");
    yield* requireProject(projectId, "read");
    return yield* readInstructionsFile(home);
  });

  const writeInstructions = Effect.fn("ProjectHome.writeInstructions")(function* (
    projectId: ProjectId,
    text: string,
  ) {
    const home = yield* homeOf(projectId, "write");
    yield* requireProject(projectId, "write");
    if (text.length > PROJECT_INSTRUCTIONS_MAX_LENGTH) {
      return yield* new ProjectContextError({
        operation: "write",
        detail: `Project instructions are limited to ${PROJECT_INSTRUCTIONS_MAX_LENGTH} characters.`,
      });
    }
    const filePath = path.join(home, PROJECT_INSTRUCTIONS_FILE_NAME);
    const failed = () =>
      new ProjectContextError({ operation: "write", detail: `Could not write ${filePath}.` });
    if (text.trim() === "") {
      yield* fileSystem.remove(filePath, { force: true }).pipe(Effect.mapError(failed));
    } else {
      yield* writeFileStringAtomically({ filePath, contents: text }).pipe(
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path),
        Effect.mapError(failed),
      );
    }
    return yield* readInstructionsFile(home);
  });

  const runtimeContext = Effect.fn("ProjectHome.runtimeContext")(function* (projectId: ProjectId) {
    const home = yield* homeOf(projectId, "read");
    // Providers grant only folders that exist, and agents write straight into these two.
    for (const folder of [PROJECT_MEMORY_FOLDER, PROJECT_FILES_FOLDER]) {
      yield* fileSystem
        .makeDirectory(path.join(home, folder), { recursive: true })
        .pipe(
          Effect.mapError(
            () =>
              new ProjectContextError({ operation: "write", detail: `Could not make ${home}.` }),
          ),
        );
    }
    const instructions = yield* readInstructionsFile(home);
    return {
      home,
      instructions: instructions.truncated
        ? `${instructions.text}\n\n[Cut at ${PROJECT_INSTRUCTIONS_MAX_LENGTH} characters. The rest is in ${path.join(home, PROJECT_INSTRUCTIONS_FILE_NAME)}.]`
        : instructions.text,
    } satisfies ProjectRuntimeContext;
  });

  const remove = Effect.fn("ProjectHome.remove")(function* (projectId: ProjectId) {
    const home = yield* homeOf(projectId, "remove");
    yield* fileSystem
      .remove(home, { recursive: true, force: true })
      .pipe(
        Effect.mapError(
          () =>
            new ProjectContextError({ operation: "remove", detail: `Could not remove ${home}.` }),
        ),
      );
  });

  const resolveHome = Effect.fn("ProjectHome.resolveHome")(function* (
    projectId: ProjectId,
    operation: ProjectContextError["operation"],
  ) {
    const home = yield* homeOf(projectId, operation);
    yield* requireProject(projectId, operation);
    return home;
  });

  const listFiles = Effect.fn("ProjectHome.listFiles")(function* (projectId: ProjectId) {
    const directory = path.join(yield* resolveHome(projectId, "read"), PROJECT_FILES_FOLDER);
    const files: Array<ProjectFile> = [];
    let truncated = false;
    const pending: Array<{ readonly folder: string; readonly prefix: string }> = [
      { folder: directory, prefix: "" },
    ];
    while (pending.length > 0 && !truncated) {
      const { folder, prefix } = pending.shift()!;
      const names = yield* fileSystem.readDirectory(folder).pipe(Effect.orElseSucceed(() => []));
      for (const name of names.toSorted()) {
        if (files.length >= PROJECT_FILES_LIST_LIMIT) {
          truncated = true;
          break;
        }
        const info = yield* fileSystem.stat(path.join(folder, name)).pipe(Effect.option);
        if (Option.isNone(info)) continue;
        const relative = prefix === "" ? name : `${prefix}/${name}`;
        if (info.value.type === "Directory") {
          pending.push({ folder: path.join(folder, name), prefix: relative });
        } else if (info.value.type === "File") {
          files.push({
            path: relative,
            sizeBytes: Number(info.value.size),
            updatedAt: isoTimestamp(info.value.mtime),
          });
        }
      }
    }
    return { files, directory, truncated } satisfies ProjectFileList;
  });

  return ProjectHome.of({
    pathFor,
    readInstructions,
    writeInstructions,
    runtimeContext,
    remove,
    resolveHome,
    listFiles,
  });
});

export const layer = Layer.effect(ProjectHome, make);

import {
  PROJECT_MEMORY_LIMITS,
  ProjectContextError,
  type ProjectId,
  type ProjectMemoryLimit,
  type ProjectMemoryList,
  type ProjectMemoryNote,
  type ProjectMemoryNoteSummary,
} from "@t3tools/contracts";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import * as ProjectHome from "./ProjectHome.ts";

export const PROJECT_MEMORY_DIRECTORY = "memory";
export const PROJECT_MEMORY_INDEX_FILE_NAME = "MEMORY.md";

const NOTE_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
// The index an agent gets at the start of a thread; the rest stays in MEMORY.md.
const START_CONTEXT_MAX_LENGTH = 12_000;

export interface ProjectMemorySaveInput {
  readonly title: string;
  readonly description: string;
  readonly body: string;
  /** Overwrites this note, as when its title changes; otherwise the slug comes from the title. */
  readonly slug?: string | undefined;
}

/**
 * A project's memory: one Markdown file per note in the home's `memory/` folder, and a
 * `MEMORY.md` index the server rebuilds from the notes' headers after every save or removal.
 */
export class ProjectMemory extends Context.Service<
  ProjectMemory,
  {
    readonly list: (projectId: ProjectId) => Effect.Effect<ProjectMemoryList, ProjectContextError>;
    readonly read: (
      projectId: ProjectId,
      slug: string,
    ) => Effect.Effect<ProjectMemoryNote, ProjectContextError>;
    readonly save: (
      projectId: ProjectId,
      input: ProjectMemorySaveInput,
    ) => Effect.Effect<ProjectMemoryNoteSummary, ProjectContextError>;
    readonly remove: (
      projectId: ProjectId,
      slug: string,
    ) => Effect.Effect<ProjectMemoryList, ProjectContextError>;
    /** The index as `MEMORY.md` holds it; empty without notes. */
    readonly renderIndex: (projectId: ProjectId) => Effect.Effect<string, ProjectContextError>;
    /** The index for a thread's first turn, or empty when the project has no notes. */
    readonly startContext: (projectId: ProjectId) => Effect.Effect<string>;
  }
>()("t3/project/ProjectMemory") {}

/** Lowercase letters, digits and hyphens, from any title that has a letter or digit. */
export function memorySlug(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[łŁ]/g, "l")
    .replace(/ß/g, "ss")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, PROJECT_MEMORY_LIMITS.titleLength).replace(/-+$/, "");
}

const singleLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** `# Title`, then `> description`, then the body. A note written by hand may lack either. */
export function parseMemoryNote(slug: string, text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let index = 0;
  const skipBlank = () => {
    while (index < lines.length && lines[index]!.trim() === "") index += 1;
  };
  skipBlank();
  let title = slug;
  const heading = /^#\s+(.+)$/.exec(lines[index] ?? "");
  if (heading) {
    title = singleLine(heading[1]!);
    index += 1;
    skipBlank();
  }
  const descriptionLines: Array<string> = [];
  while (index < lines.length && /^>\s?/.test(lines[index]!)) {
    descriptionLines.push(lines[index]!.replace(/^>\s?/, ""));
    index += 1;
  }
  return {
    title,
    description: singleLine(descriptionLines.join(" ")),
    body: lines.slice(index).join("\n").trim(),
  };
}

const renderNote = (note: { title: string; description: string; body: string }) =>
  `# ${note.title}\n${note.description === "" ? "" : `> ${note.description}\n`}\n${note.body}\n`;

const indexLine = (note: Pick<ProjectMemoryNoteSummary, "slug" | "title" | "description">) =>
  `- [${note.title.replaceAll("]", "\\]")}](${note.slug}.md)${note.description === "" ? "" : `: ${note.description}`}`;

/** The index a thread gets at its first turn, or empty without notes. */
export function renderMemoryStartContext(
  indexPath: string,
  notes: ReadonlyArray<Pick<ProjectMemoryNoteSummary, "slug" | "title" | "description">>,
): string {
  if (notes.length === 0) return "";
  let index = notes.map(indexLine).join("\n");
  if (index.length > START_CONTEXT_MAX_LENGTH) {
    const cut = index.slice(0, START_CONTEXT_MAX_LENGTH);
    const shown = cut.slice(0, cut.lastIndexOf("\n"));
    index = `${shown}\n[${notes.length - shown.split("\n").length} more notes in ${indexPath}.]`;
  }
  return [
    "<project_memory>",
    `The project's memory index (${indexPath}). Read a note whose description matches the task before you start it.`,
    index.replaceAll(/<(\/?)(project_memory)/gi, "‹$1$2"),
    "</project_memory>",
  ].join("\n");
}

// One lock for every project: saves are rare, and the index must see every finished write.
const writes = Semaphore.makeUnsafe(1);

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const projectHome = yield* ProjectHome.ProjectHome;

  const failure = (
    operation: ProjectContextError["operation"],
    detail: string,
    limit?: ProjectMemoryLimit,
  ) => new ProjectContextError({ operation, detail, ...(limit === undefined ? {} : { limit }) });

  const directoryOf = (home: string) => path.join(home, PROJECT_MEMORY_DIRECTORY);

  const readNotes = Effect.fnUntraced(function* (directory: string) {
    const names = yield* fileSystem.readDirectory(directory).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === "NotFound",
        () => Effect.succeed([] as Array<string>),
      ),
      Effect.mapError(() => failure("read", `Could not read ${directory}.`)),
    );
    const notes: Array<ProjectMemoryNote> = [];
    for (const name of names.toSorted()) {
      const slug = NOTE_FILE.exec(name)?.[1];
      if (slug === undefined || name === PROJECT_MEMORY_INDEX_FILE_NAME) continue;
      const note = yield* readNoteFile(directory, slug).pipe(Effect.option);
      if (Option.isSome(note)) notes.push(note.value);
    }
    return notes;
  });

  const readNoteFile = Effect.fnUntraced(function* (directory: string, slug: string) {
    const filePath = path.join(directory, `${slug}.md`);
    const info = yield* fileSystem.stat(filePath);
    if (info.type !== "File") return yield* failure("read", `${slug} is not a note.`);
    const text = yield* fileSystem.readFileString(filePath);
    return {
      slug,
      ...parseMemoryNote(slug, text),
      sizeBytes: Number(info.size),
      updatedAt: ProjectHome.isoTimestamp(info.mtime),
    } satisfies ProjectMemoryNote;
  });

  const summaryOf = ({ body: _body, ...summary }: ProjectMemoryNote): ProjectMemoryNoteSummary =>
    summary;

  const writeIndex = Effect.fnUntraced(function* (directory: string) {
    const notes = yield* readNotes(directory);
    const filePath = path.join(directory, PROJECT_MEMORY_INDEX_FILE_NAME);
    const failed = () => failure("write", `Could not write ${filePath}.`);
    if (notes.length === 0) {
      yield* fileSystem.remove(filePath, { force: true }).pipe(Effect.mapError(failed));
    } else {
      yield* writeFileStringAtomically({
        filePath,
        contents: `${notes.map(indexLine).join("\n")}\n`,
      }).pipe(
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path),
        Effect.mapError(failed),
      );
    }
    return notes;
  });

  const list = Effect.fn("ProjectMemory.list")(function* (projectId: ProjectId) {
    const directory = directoryOf(yield* projectHome.resolveHome(projectId, "read"));
    const notes = yield* readNotes(directory);
    return { notes: notes.map(summaryOf), directory } satisfies ProjectMemoryList;
  });

  const read = Effect.fn("ProjectMemory.read")(function* (projectId: ProjectId, slug: string) {
    const directory = directoryOf(yield* projectHome.resolveHome(projectId, "read"));
    if (!NOTE_FILE.test(`${slug}.md`) || `${slug}.md` === PROJECT_MEMORY_INDEX_FILE_NAME)
      return yield* failure("read", `"${slug}" is not a note's slug.`);
    return yield* readNoteFile(directory, slug).pipe(
      Effect.mapError((error) =>
        error._tag === "ProjectContextError"
          ? error
          : failure(
              "read",
              error.reason._tag === "NotFound"
                ? `The note "${slug}" was not found.`
                : `Could not read the note "${slug}".`,
            ),
      ),
    );
  });

  const save = Effect.fn("ProjectMemory.save")(function* (
    projectId: ProjectId,
    input: ProjectMemorySaveInput,
  ) {
    const directory = directoryOf(yield* projectHome.resolveHome(projectId, "write"));
    const title = singleLine(input.title);
    const description = singleLine(input.description);
    const body = input.body.trim();
    const slug = input.slug === undefined ? memorySlug(title) : input.slug;
    if (title === "") return yield* failure("write", "A note needs a title.");
    if (!NOTE_FILE.test(`${slug}.md`) || `${slug}.md` === PROJECT_MEMORY_INDEX_FILE_NAME)
      return yield* failure(
        "write",
        input.slug === undefined
          ? "The title needs a letter or digit to name the note's file."
          : `"${slug}" is not a note's slug: use lowercase letters, digits and hyphens.`,
      );
    if (title.length > PROJECT_MEMORY_LIMITS.titleLength)
      return yield* failure(
        "write",
        `titleLength: a title is limited to ${PROJECT_MEMORY_LIMITS.titleLength} characters.`,
        "titleLength",
      );
    if (description.length > PROJECT_MEMORY_LIMITS.descriptionLength)
      return yield* failure(
        "write",
        `descriptionLength: a description is limited to ${PROJECT_MEMORY_LIMITS.descriptionLength} characters.`,
        "descriptionLength",
      );
    if (new TextEncoder().encode(body).length > PROJECT_MEMORY_LIMITS.bodyBytes)
      return yield* failure(
        "write",
        `bodyBytes: a note's body is limited to ${PROJECT_MEMORY_LIMITS.bodyBytes} bytes. Split it into notes by topic.`,
        "bodyBytes",
      );
    return yield* writes.withPermits(1)(
      Effect.gen(function* () {
        const existing = yield* readNotes(directory);
        if (
          existing.length >= PROJECT_MEMORY_LIMITS.notes &&
          !existing.some((note) => note.slug === slug)
        )
          return yield* failure(
            "write",
            `notes: a project keeps at most ${PROJECT_MEMORY_LIMITS.notes} notes. Update or delete one first.`,
            "notes",
          );
        const filePath = path.join(directory, `${slug}.md`);
        yield* writeFileStringAtomically({
          filePath,
          contents: renderNote({ title, description, body }),
        }).pipe(
          Effect.provideService(FileSystem.FileSystem, fileSystem),
          Effect.provideService(Path.Path, path),
          Effect.mapError(() => failure("write", `Could not write ${filePath}.`)),
        );
        const notes = yield* writeIndex(directory);
        const saved = notes.find((note) => note.slug === slug);
        return saved === undefined
          ? yield* failure("write", `Could not read ${filePath} back.`)
          : summaryOf(saved);
      }),
    );
  });

  const remove = Effect.fn("ProjectMemory.remove")(function* (projectId: ProjectId, slug: string) {
    const directory = directoryOf(yield* projectHome.resolveHome(projectId, "remove"));
    if (!NOTE_FILE.test(`${slug}.md`) || `${slug}.md` === PROJECT_MEMORY_INDEX_FILE_NAME)
      return yield* failure("remove", `"${slug}" is not a note's slug.`);
    return yield* writes.withPermits(1)(
      Effect.gen(function* () {
        const filePath = path.join(directory, `${slug}.md`);
        const exists = yield* fileSystem
          .exists(filePath)
          .pipe(Effect.mapError(() => failure("remove", `Could not read ${filePath}.`)));
        if (!exists) return yield* failure("remove", `The note "${slug}" was not found.`);
        yield* fileSystem
          .remove(filePath)
          .pipe(Effect.mapError(() => failure("remove", `Could not remove ${filePath}.`)));
        const notes = yield* writeIndex(directory);
        return { notes: notes.map(summaryOf), directory } satisfies ProjectMemoryList;
      }),
    );
  });

  const renderIndex = Effect.fn("ProjectMemory.renderIndex")(function* (projectId: ProjectId) {
    const { notes } = yield* list(projectId);
    return notes.map(indexLine).join("\n");
  });

  const startContext = Effect.fn("ProjectMemory.startContext")(function* (projectId: ProjectId) {
    const directory = directoryOf(projectHome.pathFor(projectId));
    const notes = yield* readNotes(directory).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("Could not read the project's memory.", cause).pipe(Effect.as([])),
      ),
    );
      return renderMemoryStartContext(path.join(directory, PROJECT_MEMORY_INDEX_FILE_NAME), notes);
    });

  return ProjectMemory.of({ list, read, save, remove, renderIndex, startContext });
});

export const layer = Layer.effect(ProjectMemory, make);

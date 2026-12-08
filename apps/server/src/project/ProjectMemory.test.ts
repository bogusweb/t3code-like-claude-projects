import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ProjectHome from "./ProjectHome.ts";
import * as ProjectMemory from "./ProjectMemory.ts";

const projectId = ProjectId.make("project:memory");

const withMemory = <A, E>(
  use: (
    memory: ProjectMemory.ProjectMemory["Service"],
    home: string,
  ) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const home = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-project-memory-" });
    const memory = yield* ProjectMemory.ProjectMemory.pipe(
      Effect.provide(
        ProjectMemory.layer.pipe(
          Layer.provide(
            Layer.mock(ProjectHome.ProjectHome)({
              pathFor: () => home,
              resolveHome: () => Effect.succeed(home),
            }),
          ),
        ),
      ),
    );
    return yield* use(memory, home);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.effect("a saved note shows in MEMORY.md and in a new thread's context until it is deleted", () =>
  withMemory((memory, home) =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      expect(yield* memory.startContext(projectId)).toBe("");

      const saved = yield* memory.save(projectId, {
        title: "Złożoność stosu",
        description: "Effect v4 everywhere",
        body: "Use Effect.fn for services.",
      });
      expect(saved.slug).toBe("zlozonosc-stosu");
      expect(yield* memory.read(projectId, saved.slug)).toMatchObject({
        title: "Złożoność stosu",
        description: "Effect v4 everywhere",
        body: "Use Effect.fn for services.",
      });
      const index = yield* fileSystem.readFileString(path.join(home, "memory", "MEMORY.md"));
      expect(index).toBe("- [Złożoność stosu](zlozonosc-stosu.md): Effect v4 everywhere\n");
      expect(yield* memory.startContext(projectId)).toContain("zlozonosc-stosu.md");

      const { notes } = yield* memory.remove(projectId, saved.slug);
      expect(notes).toEqual([]);
      expect(yield* fileSystem.exists(path.join(home, "memory", "MEMORY.md"))).toBe(false);
      expect(yield* memory.startContext(projectId)).toBe("");
    }),
  ),
);

it.effect(
  "parallel saves keep every note and one consistent index, with notes written by hand",
  () =>
    withMemory((memory, home) =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        yield* fileSystem.makeDirectory(path.join(home, "memory"), { recursive: true });
        yield* fileSystem.writeFileString(
          path.join(home, "memory", "by-hand.md"),
          "# By hand\n> Written by an agent's shell\n\nbody\n",
        );
        yield* Effect.forEach(
          ["Alpha", "Beta", "Gamma"],
          (title) => memory.save(projectId, { title, description: title, body: title }),
          { concurrency: "unbounded" },
        );
        const { notes } = yield* memory.list(projectId);
        expect(notes.map((note) => note.slug)).toEqual(["alpha", "beta", "by-hand", "gamma"]);
        const index = yield* fileSystem.readFileString(path.join(home, "memory", "MEMORY.md"));
        expect(index.trim().split("\n")).toHaveLength(4);
      }),
    ),
);

it.effect("a note outside the limits or with a path for a slug is refused", () =>
  withMemory((memory) =>
    Effect.gen(function* () {
      const tooLong = yield* memory
        .save(projectId, { title: "Big", description: "", body: "x".repeat(64_000) })
        .pipe(Effect.flip);
      expect(tooLong.limit).toBe("bodyBytes");
      const escaped = yield* memory.read(projectId, "../INSTRUCTIONS").pipe(Effect.flip);
      expect(escaped.detail).toMatch(/slug/);
      expect((yield* memory.list(projectId)).notes).toEqual([]);
    }),
  ),
);

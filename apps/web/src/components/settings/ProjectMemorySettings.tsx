import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  PROJECT_MEMORY_LIMITS,
  type ProjectMemoryNoteSummary,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ChevronRightIcon, FolderOpenIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { formatBytes } from "../../lib/formatBytes";
import { useRemoteOpenState } from "../../remoteOpen";
import type { SidebarProjectGroupMember } from "../../sidebarProjectGrouping";
import { projectMemoryEnvironment } from "../../state/projectMemory";
import { useEnvironmentQuery } from "../../state/query";
import { useEnvironmentScope } from "../../state/session";
import { shellEnvironment } from "../../state/shell";
import { useAtomCommand } from "../../state/use-atom-command";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { SettingsSection } from "./settingsLayout";

/** Each checkout is its own project record on its machine, so each keeps its own memory. */
export function ProjectMemorySettings({
  members,
}: {
  members: ReadonlyArray<SidebarProjectGroupMember>;
}) {
  const gt = useGT();
  return (
    <SettingsSection
      id="project-memory"
      title={gt`Project memory`}
      description={gt`Notes every thread of this project reads at its start. Agents save them on request or on their own; you can read and delete them here.`}
    >
      {members.map((member) => (
        <MemberMemory
          key={member.physicalProjectKey}
          member={member}
          showLocation={members.length > 1}
        />
      ))}
    </SettingsSection>
  );
}

export function ProjectFilesSettings({
  members,
}: {
  members: ReadonlyArray<SidebarProjectGroupMember>;
}) {
  const gt = useGT();
  return (
    <SettingsSection
      id="project-files"
      title={gt`Project files`}
      description={gt`Reports, analyses and other results of this project's threads that do not belong in a repository.`}
    >
      {members.map((member) => (
        <MemberFiles
          key={member.physicalProjectKey}
          member={member}
          showLocation={members.length > 1}
        />
      ))}
    </SettingsSection>
  );
}

function MemberLocation({ member }: { member: SidebarProjectGroupMember }) {
  return (
    <p className="truncate text-xs font-medium text-muted-foreground">
      {member.environmentLabel ?? member.environmentId} · {member.workspaceRoot}
    </p>
  );
}

function LoadingRows() {
  return (
    <div className="grid gap-2 px-3 py-3 sm:px-4">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

function MemberMemory({
  member,
  showLocation,
}: {
  member: SidebarProjectGroupMember;
  showLocation: boolean;
}) {
  const gt = useGT();
  const environmentId = member.environmentId;
  const query = useEnvironmentQuery(
    projectMemoryEnvironment.memory({ environmentId, input: { projectId: member.id } }),
  );
  const canRemove = useAtomValue(projectMemoryEnvironment.remove.permissionAtom(environmentId));
  const remove = useAtomCommand(projectMemoryEnvironment.remove, {
    label: "remove project memory note",
    reportFailure: false,
  });
  const [pending, setPending] = useState<ProjectMemoryNoteSummary | null>(null);
  const [removing, setRemoving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const confirmRemove = async () => {
    if (!pending) return;
    setRemoving(true);
    setFailure(null);
    const result = await remove({
      environmentId,
      input: { projectId: member.id, slug: pending.slug },
    });
    setRemoving(false);
    if (result._tag === "Success") {
      setPending(null);
      return;
    }
    const error = squashAtomCommandFailure(result);
    setFailure(error instanceof Error ? error.message : gt`Could not delete the note.`);
  };

  if (query.data === null && query.isPending) return <LoadingRows />;
  if (query.data === null && query.error !== null) {
    return (
      <p className="px-3 py-3 text-sm text-destructive-foreground sm:px-4">
        {gt`Could not load the memory: ${{ error: query.error }}`}
      </p>
    );
  }

  const notes = query.data?.notes ?? [];
  return (
    <div className="grid gap-2 px-3 py-3 sm:px-4">
      {showLocation ? <MemberLocation member={member} /> : null}
      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          <T>No notes yet. Ask an agent in a thread of this project to remember something.</T>
        </p>
      ) : (
        <ul className="grid divide-y divide-border">
          {notes.map((note) => (
            <NoteRow
              key={note.slug}
              environmentId={environmentId}
              projectId={member.id}
              note={note}
              onDelete={canRemove ? () => setPending(note) : null}
            />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {gt`${{ count: notes.length.toLocaleString() }} / ${{
            limit: PROJECT_MEMORY_LIMITS.notes.toLocaleString(),
          }} notes`}
        </span>
        {query.data?.directory ? (
          <p className="truncate text-xs text-muted-foreground/80">
            {gt`Stored in ${{ path: query.data.directory }}`}
          </p>
        ) : null}
      </div>
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !removing) {
            setPending(null);
            setFailure(null);
          }
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{gt`Delete “${{ title: pending?.title ?? "" }}”?`}</AlertDialogTitle>
            <AlertDialogDescription>
              <T>Threads of this project will no longer see this note.</T>
            </AlertDialogDescription>
            {failure ? (
              <p aria-live="polite" className="text-sm text-destructive">
                {failure}
              </p>
            ) : null}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose disabled={removing} render={<Button variant="outline" />}>
              <T>Cancel</T>
            </AlertDialogClose>
            <Button variant="destructive" disabled={removing} onClick={() => void confirmRemove()}>
              {removing ? gt`Deleting…` : gt`Delete note`}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}

function NoteRow({
  environmentId,
  projectId,
  note,
  onDelete,
}: {
  environmentId: SidebarProjectGroupMember["environmentId"];
  projectId: SidebarProjectGroupMember["id"];
  note: ProjectMemoryNoteSummary;
  onDelete: (() => void) | null;
}) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);
  return (
    <li className="py-2">
      <div className="flex items-start gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
          onClick={() => setExpanded((value) => !value)}
        >
          <ChevronRightIcon
            className={`mt-0.5 size-4 shrink-0 text-muted-foreground ${expanded ? "rotate-90" : ""}`}
          />
          <span className="grid min-w-0 gap-0.5">
            <span className="truncate text-sm font-medium">{note.title}</span>
            {note.description ? (
              <span className="text-xs text-muted-foreground">{note.description}</span>
            ) : null}
          </span>
        </button>
        <span className="shrink-0 pt-0.5 text-xs text-muted-foreground">
          {formatRelativeTimeLabel(note.updatedAt)} · {formatBytes(note.sizeBytes)}
        </span>
        {onDelete ? (
          <Button
            size="icon-micro"
            variant="ghost"
            aria-label={gt`Delete note ${{ title: note.title }}`}
            onClick={onDelete}
          >
            <Trash2Icon />
          </Button>
        ) : null}
      </div>
      {expanded ? (
        <NotePreview environmentId={environmentId} projectId={projectId} slug={note.slug} />
      ) : null}
    </li>
  );
}

function NotePreview({
  environmentId,
  projectId,
  slug,
}: {
  environmentId: SidebarProjectGroupMember["environmentId"];
  projectId: SidebarProjectGroupMember["id"];
  slug: string;
}) {
  const gt = useGT();
  const query = useEnvironmentQuery(
    projectMemoryEnvironment.note({ environmentId, input: { projectId, slug } }),
  );
  if (query.data === null && query.isPending) return <Skeleton className="mt-2 ml-6 h-16" />;
  if (query.data === null && query.error !== null) {
    return (
      <p className="mt-2 ml-6 text-xs text-destructive-foreground">
        {gt`Could not load the note: ${{ error: query.error }}`}
      </p>
    );
  }
  return (
    <pre className="mt-2 ml-6 max-h-64 overflow-auto rounded-md bg-muted/50 p-2 font-mono text-xs whitespace-pre-wrap">
      {query.data?.body}
    </pre>
  );
}

function MemberFiles({
  member,
  showLocation,
}: {
  member: SidebarProjectGroupMember;
  showLocation: boolean;
}) {
  const gt = useGT();
  const environmentId = member.environmentId;
  const query = useEnvironmentQuery(
    projectMemoryEnvironment.files({ environmentId, input: { projectId: member.id } }),
  );
  const remote = useRemoteOpenState(environmentId);
  const canOperateHost = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const openFolder = useAtomCommand(shellEnvironment.openInEditor, "open project files folder");

  if (query.data === null && query.isPending) return <LoadingRows />;
  if (query.data === null && query.error !== null) {
    return (
      <p className="px-3 py-3 text-sm text-destructive-foreground sm:px-4">
        {gt`Could not load the files: ${{ error: query.error }}`}
      </p>
    );
  }

  const files = query.data?.files ?? [];
  const directory = query.data?.directory;
  const canOpenFolder =
    window.desktopBridge !== undefined && remote.mode === "local-exec" && canOperateHost;
  return (
    <div className="grid gap-2 px-3 py-3 sm:px-4">
      {showLocation ? <MemberLocation member={member} /> : null}
      {files.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          <T>No files yet. Threads save them in the files folder of the project home.</T>
        </p>
      ) : (
        <ul className="grid divide-y divide-border">
          {files.map((file) => (
            <li key={file.path} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate font-mono text-xs">{file.path}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatRelativeTimeLabel(file.updatedAt)} · {formatBytes(file.sizeBytes)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {query.data?.truncated ? (
        <p className="text-xs text-warning-foreground">
          {gt`Only the first ${{ count: files.length.toLocaleString() }} files are shown.`}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {directory ? (
          <p className="truncate text-xs text-muted-foreground/80">
            {gt`Stored in ${{ path: directory }}`}
          </p>
        ) : null}
        {directory && canOpenFolder ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void openFolder({ environmentId, input: { cwd: directory, editor: "file-manager" } })
            }
          >
            <FolderOpenIcon />
            <T>Open folder</T>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

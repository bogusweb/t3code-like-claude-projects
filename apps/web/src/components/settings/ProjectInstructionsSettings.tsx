import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { PROJECT_INSTRUCTIONS_MAX_LENGTH } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useState } from "react";

import type { SidebarProjectGroupMember } from "../../sidebarProjectGrouping";
import { projectInstructionsEnvironment } from "../../state/projectInstructions";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { Textarea } from "../ui/textarea";
import { SettingsSection } from "./settingsLayout";

/** Each checkout is its own project record on its machine, so each keeps its own instructions. */
export function ProjectInstructionsSettings({
  members,
}: {
  members: ReadonlyArray<SidebarProjectGroupMember>;
}) {
  const gt = useGT();
  return (
    <SettingsSection
      id="project-instructions"
      title={gt`Project instructions`}
      description={gt`Every thread of this project gets these instructions at its next turn, alongside the repository's AGENTS.md and CLAUDE.md.`}
    >
      {members.map((member) => (
        <MemberInstructions
          key={member.physicalProjectKey}
          member={member}
          showLocation={members.length > 1}
        />
      ))}
    </SettingsSection>
  );
}

function MemberInstructions({
  member,
  showLocation,
}: {
  member: SidebarProjectGroupMember;
  showLocation: boolean;
}) {
  const gt = useGT();
  const environmentId = member.environmentId;
  const query = useEnvironmentQuery(
    projectInstructionsEnvironment.instructions({
      environmentId,
      input: { projectId: member.id },
    }),
  );
  const canEdit = useAtomValue(projectInstructionsEnvironment.write.permissionAtom(environmentId));
  const write = useAtomCommand(projectInstructionsEnvironment.write, {
    label: "write project instructions",
    reportFailure: false,
  });
  const saved = query.data?.text ?? "";
  // Null while the field shows the saved text, so a refetch updates an untouched field.
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const text = draft ?? saved;
  const dirty = draft !== null && draft !== saved;
  const tooLong = text.length > PROJECT_INSTRUCTIONS_MAX_LENGTH;

  const save = async () => {
    if (draft === null) return;
    setSaving(true);
    setFailure(null);
    const result = await write({ environmentId, input: { projectId: member.id, text: draft } });
    setSaving(false);
    if (result._tag === "Success") {
      setDraft(null);
      return;
    }
    const error = squashAtomCommandFailure(result);
    setFailure(error instanceof Error ? error.message : gt`Could not save the instructions.`);
  };

  if (query.data === null && query.isPending) {
    return (
      <div className="grid gap-2 px-3 py-3 sm:px-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (query.data === null && query.error !== null) {
    return (
      <p className="px-3 py-3 text-sm text-destructive-foreground sm:px-4">
        {gt`Could not load the instructions: ${{ error: query.error }}`}
      </p>
    );
  }

  return (
    <div className="grid gap-2 px-3 py-3 sm:px-4">
      {showLocation ? (
        <p className="truncate text-xs font-medium text-muted-foreground">
          {member.environmentLabel ?? environmentId} · {member.workspaceRoot}
        </p>
      ) : null}
      <Textarea
        aria-label={gt`Project instructions`}
        placeholder={gt`For example: branch from develop, write commit messages in Polish, ask before running migrations.`}
        className="font-mono"
        size="sm"
        disabled={!canEdit || saving}
        value={text}
        aria-invalid={tooLong || undefined}
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
      {query.data?.truncated ? (
        <p className="text-xs text-warning-foreground">
          <T>
            The file on disk is longer than the limit, so only its beginning is shown. Saving keeps
            only what is shown.
          </T>
        </p>
      ) : null}
      {failure ? <p className="text-xs text-destructive-foreground">{failure}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={
            tooLong ? "text-xs text-destructive-foreground" : "text-xs text-muted-foreground"
          }
        >
          {gt`${{ count: text.length.toLocaleString() }} / ${{
            limit: PROJECT_INSTRUCTIONS_MAX_LENGTH.toLocaleString(),
          }} characters`}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!dirty || saving}
            onClick={() => {
              setDraft(null);
              setFailure(null);
            }}
          >
            <T>Discard</T>
          </Button>
          <Button
            size="sm"
            disabled={!canEdit || !dirty || saving || tooLong}
            onClick={() => void save()}
          >
            {saving ? gt`Saving…` : gt`Save`}
          </Button>
        </div>
      </div>
      {query.data?.home ? (
        <p className="truncate text-xs text-muted-foreground/80">
          {gt`Stored in ${{ path: query.data.home }}`}
        </p>
      ) : null}
    </div>
  );
}

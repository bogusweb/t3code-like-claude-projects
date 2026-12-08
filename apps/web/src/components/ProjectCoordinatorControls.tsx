import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedProjectRef } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useState } from "react";

import { useProject } from "../state/entities";
import { projectEnvironment } from "../state/projects";
import { useAtomCommand } from "../state/use-atom-command";
import { buildThreadRouteParams } from "../threadRoutes";
import { Button } from "./ui/button";

/** Enables or disables a project's coordinator; once enabled, opens its thread. */
export function ProjectCoordinatorControls(props: {
  readonly projectRef: ScopedProjectRef | null;
}) {
  const gt = useGT();
  const { projectRef } = props;
  const project = useProject(projectRef);
  const canChange = useAtomValue(
    projectEnvironment.setCoordinator.permissionAtom(projectRef?.environmentId ?? null),
  );
  const setCoordinator = useAtomCommand(
    projectEnvironment.setCoordinator,
    "set project coordinator",
  );
  const [pending, setPending] = useState(false);
  if (projectRef === null || project === null) return null;

  const change = async (enabled: boolean) => {
    setPending(true);
    await setCoordinator({
      environmentId: projectRef.environmentId,
      input: { projectId: projectRef.projectId, enabled },
    });
    setPending(false);
  };
  const coordinatorThreadId = project.coordinatorThreadId ?? null;
  const disabled = !canChange || pending;

  if (coordinatorThreadId === null) {
    return (
      <Button size="sm" disabled={disabled} onClick={() => void change(true)}>
        {gt`Enable coordinator`}
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        render={
          <Link
            to="/$environmentId/$threadId"
            params={buildThreadRouteParams(
              scopeThreadRef(projectRef.environmentId, coordinatorThreadId),
            )}
          />
        }
      >
        {gt`Open`}
      </Button>
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => void change(false)}>
        {gt`Disable`}
      </Button>
    </div>
  );
}

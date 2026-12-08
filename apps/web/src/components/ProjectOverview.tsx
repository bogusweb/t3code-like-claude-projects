import { useAtomValue } from "@effect/atom-react";
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  buildProjectOverviewGroups,
  resolveProjectOverviewGroup,
  type ProjectOverviewGroup,
} from "@t3tools/client-runtime/state/project-overview";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import {
  resolveThreadListRowStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { resolveThreadCurrentPullRequestLink } from "@t3tools/client-runtime/thread-pull-requests";
import type { EnvironmentId, ProjectId, ScheduledTask } from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { AsyncResult } from "effect/reactivity";
import { msg, T, useGT, useMessages, Var, type Msg } from "gt-react";
import { PlusIcon, SettingsIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "../env";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { useSidebarProjectGroups } from "../hooks/useSidebarProjectGroups";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import {
  buildSidebarProjectPickerEntries,
  resolveSidebarProjectScopeKeys,
  type SidebarProjectSnapshot,
} from "../sidebarProjectGrouping";
import { environmentAtomList, environmentIdsKey } from "../state/environmentAtomList";
import { useConnectedEnvironmentIds } from "../state/environments";
import { useDelegatedUnderParent, useQuietThreadShells, useServerConfigs } from "../state/entities";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../state/olderSettledShelf";
import { serverEnvironment } from "../state/server";
import { buildThreadRouteParams } from "../threadRoutes";
import { useUiStateStore } from "../uiStateStore";
import { resolveThreadLastVisitedAt } from "./Sidebar.logic";
import { ProjectCoordinatorControls } from "./ProjectCoordinatorControls";
import { ProjectFavicon } from "./ProjectFavicon";
import { PullRequestGlyph } from "./pullRequest/pullRequestIcons";
import { RelativeTime } from "./RelativeTime";
import { Button } from "./ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "./ui/empty";
import { SidebarInset } from "./ui/sidebar";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "./WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "./WorkspacePageContainer";
import { WorkspacePageHeader } from "./WorkspacePageHeader";

const GROUP_LABELS: Record<ProjectOverviewGroup, string | Msg> = {
  "waiting-on-you": msg({ context: "project overview group" })`Waiting on you`,
  working: msg({ context: "project overview group" })`Working`,
  "ready-for-review": msg({ context: "project overview group" })`Ready for review`,
  landing: msg({ context: "project overview group" })`Landing`,
  idle: msg({ context: "project overview group" })`Idle`,
  resolved: msg({ context: "project overview group" })`Resolved`,
};

const ATTENTION_LABELS: Partial<Record<ThreadListStatus, string | Msg>> = {
  approval: msg({ context: "thread status: needs approval" })`Approval`,
  input: msg({ context: "thread status: needs user input" })`Input`,
  request: msg({ context: "thread status: guest request" })`Request`,
  failed: msg({ context: "thread status" })`Failed`,
  limited: msg({ context: "thread status: usage limited" })`Limited`,
};

const GROUP_ROW_LIMIT = 8;
const RESOLVED_ROW_LIMIT = 5;
const RESOLVED_PAGE = 10;

const scheduledTasksAtom = environmentAtomList(
  "web-project-overview-scheduled-tasks",
  (environmentId) => serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
);

interface OverviewThread {
  readonly thread: EnvironmentThreadShell;
  readonly status: ThreadListStatus;
  readonly pullRequest: ReturnType<typeof resolveThreadCurrentPullRequestLink>;
}

export function ProjectOverview(props: { readonly projectKey: string }) {
  const gt = useGT();
  const groups = useSidebarProjectGroups();
  const [resolvedKey] = resolveSidebarProjectScopeKeys({
    groups,
    keys: [props.projectKey],
    canClearMissingScope: true,
  });
  const group = groups.find((candidate) => candidate.projectKey === resolvedKey) ?? null;
  return (
    <SidebarInset
      {...workspaceAreaProps("project-overview", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden bg-background">
        <WorkspacePageHeader electron={isElectron} className="relative bg-background">
          <WorkspaceBreadcrumb ariaLabel={gt`Project overview breadcrumb`}>
            <WorkspaceBreadcrumbItem current>
              <h1 className="flex min-w-0 items-center gap-2 truncate">
                {group ? <ProjectFavicon project={group} className="size-4 shrink-0" /> : null}
                <span className="truncate">
                  {group ? group.displayName : <T context="page title">Project overview</T>}
                </span>
              </h1>
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
          <div className="min-w-0 flex-1" />
          {group ? <ProjectOverviewActions group={group} /> : null}
        </WorkspacePageHeader>
        <div className="topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
          {group ? (
            <ProjectOverviewBody group={group} />
          ) : (
            <Empty className="h-full">
              <EmptyHeader>
                <EmptyTitle>
                  <T>Project not found</T>
                </EmptyTitle>
                <EmptyDescription>
                  <T>It may have been removed, or its machine is not connected.</T>
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </div>
    </SidebarInset>
  );
}

function ProjectOverviewActions(props: { readonly group: SidebarProjectSnapshot }) {
  const navigate = useNavigate();
  const newThreadContext = useHandleNewThread();
  const startThread = () => {
    const [entry] = buildSidebarProjectPickerEntries({
      groups: [props.group],
      preferredProjectRef: null,
    });
    const target = entry?.targetProject ?? props.group;
    void newThreadContext.handleNewThread(scopeProjectRef(target.environmentId, target.id));
  };
  return (
    <div className="flex items-center gap-1.5 [-webkit-app-region:no-drag]">
      <Button
        size="sm"
        variant="outline"
        onClick={() =>
          void navigate({
            to: "/settings/projects",
            search: { project: props.group.projectKey, machine: undefined },
          })
        }
      >
        <SettingsIcon aria-hidden />
        <T>Project settings</T>
      </Button>
      <Button size="sm" onClick={startThread}>
        <PlusIcon aria-hidden />
        <T>New thread</T>
      </Button>
    </div>
  );
}

function ProjectOverviewBody(props: { readonly group: SidebarProjectSnapshot }) {
  const { group } = props;
  const allThreads = useQuietThreadShells();
  const delegatedUnderParent = useDelegatedUnderParent();
  const serverConfigs = useServerConfigs();
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<ProjectOverviewGroup>>(
    () => new Set(),
  );
  const [resolvedLimit, setResolvedLimit] = useState(RESOLVED_ROW_LIMIT);

  const scopedProjectKeys = new Set(
    group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
  );
  const projectThreads = filterVisibleThreadListThreads(allThreads, {
    scopedProjectKeys,
    delegatedUnderParent,
  });
  const olderSettledShelf = useOlderSettledShelf({
    scopes: group.memberProjectRefs
      .filter((ref) => serverConfigs.has(ref.environmentId))
      .reduce<Array<{ environmentId: EnvironmentId; projectIds: ProjectId[] }>>((scopes, ref) => {
        const scope = scopes.find((entry) => entry.environmentId === ref.environmentId);
        if (scope) scope.projectIds.push(ref.projectId);
        else scopes.push({ environmentId: ref.environmentId, projectIds: [ref.projectId] });
        return scopes;
      }, []),
    expanded: resolvedLimit > RESOLVED_ROW_LIMIT,
    visibleCount: resolvedLimit,
  });

  const entries = new Map<EnvironmentThreadShell, OverviewThread>();
  const overviewGroups = buildProjectOverviewGroups(
    projectThreads.filter(
      (thread) => thread.settledOverride !== "settled" || olderSettledShelf.isListed(thread),
    ),
    (thread) => {
      const status = resolveThreadListRowStatus({
        ...thread,
        lastVisitedAt: resolveThreadLastVisitedAt(
          thread.lastVisitedAt,
          localLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
        ),
      });
      const pullRequest = resolveThreadCurrentPullRequestLink(thread.pullRequests);
      entries.set(thread, { thread, status, pullRequest });
      return resolveProjectOverviewGroup({
        status,
        settled: thread.settledOverride === "settled",
        pullRequest: pullRequest?.snapshot ?? null,
      });
    },
  );
  const resolvedThreads = overviewGroups.find((entry) => entry.group === "resolved")?.threads ?? [];
  useOlderSettledShelfGrowth(olderSettledShelf, resolvedThreads);
  const unloadedResolvedCount = olderSettledShelf.unloadedCount(projectThreads);

  const openPullRequests = [...entries.values()].filter(
    (entry) => entry.pullRequest?.snapshot?.state === "open",
  );

  return (
    <WorkspacePageContainer width="expanded" className="min-h-full">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6" data-testid="project-overview-groups">
          {overviewGroups.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>
                    <T>No threads yet</T>
                  </EmptyTitle>
                  <EmptyDescription>
                    <T>Start a thread in this project and it shows up here.</T>
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          ) : null}
          {overviewGroups.map(({ group: overviewGroup, threads }) => {
            const isResolved = overviewGroup === "resolved";
            const expanded = expandedGroups.has(overviewGroup);
            const limit = isResolved ? resolvedLimit : expanded ? threads.length : GROUP_ROW_LIMIT;
            const hiddenCount =
              threads.length -
              Math.min(limit, threads.length) +
              (isResolved ? unloadedResolvedCount : 0);
            return (
              <ProjectOverviewGroupSection
                key={overviewGroup}
                group={overviewGroup}
                count={threads.length + (isResolved ? unloadedResolvedCount : 0)}
                threads={threads.slice(0, limit).map((thread) => entries.get(thread)!)}
                hiddenCount={hiddenCount}
                loading={isResolved && olderSettledShelf.loading}
                onShowMore={() => {
                  if (isResolved) setResolvedLimit((current) => current + RESOLVED_PAGE);
                  else setExpandedGroups((current) => new Set(current).add(overviewGroup));
                }}
              />
            );
          })}
        </div>
        {/* Memory and project files (E2) join as further OverviewPanels. */}
        <aside className="flex min-w-0 flex-col gap-6">
          <CoordinatorPanel group={group} />
          <OpenPullRequestsPanel entries={openPullRequests} />
          <ScheduledTasksPanel group={group} />
        </aside>
      </div>
    </WorkspacePageContainer>
  );
}

function ProjectOverviewGroupSection(props: {
  readonly group: ProjectOverviewGroup;
  readonly count: number;
  readonly threads: ReadonlyArray<OverviewThread>;
  readonly hiddenCount: number;
  readonly loading: boolean;
  readonly onShowMore: () => void;
}) {
  const m = useMessages();
  const headingId = `project-overview-${props.group}`;
  return (
    <section aria-labelledby={headingId} data-overview-group={props.group}>
      <h2
        id={headingId}
        className="mb-2 flex items-baseline gap-2 text-sm font-medium text-foreground"
      >
        {m(GROUP_LABELS[props.group])}
        <span className="text-xs tabular-nums text-muted-foreground">{props.count}</span>
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {props.threads.map((entry) => (
          <ProjectOverviewThreadRow
            key={scopedThreadKey(scopeThreadRef(entry.thread.environmentId, entry.thread.id))}
            entry={entry}
          />
        ))}
      </ul>
      {props.hiddenCount > 0 ? (
        <Button
          size="sm"
          variant="ghost"
          className="mt-1"
          disabled={props.loading}
          onClick={props.onShowMore}
        >
          {props.loading ? (
            <T>Loading…</T>
          ) : (
            <T>
              Show <Var>{props.hiddenCount}</Var> more
            </T>
          )}
        </Button>
      ) : null}
    </section>
  );
}

function ProjectOverviewThreadRow(props: { readonly entry: OverviewThread }) {
  const m = useMessages();
  const { thread, status, pullRequest } = props.entry;
  const attention = ATTENTION_LABELS[status];
  const activityAt = resolveThreadActivityTimestamp(thread);
  return (
    <li>
      <Link
        to="/$environmentId/$threadId"
        params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
        className="flex min-w-0 items-center gap-3 px-3 py-2 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1 truncate text-foreground">{thread.title}</span>
        {attention ? (
          <span className="shrink-0 text-xs font-medium text-warning-foreground">
            {m(attention)}
          </span>
        ) : null}
        {pullRequest ? (
          <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            <PullRequestGlyph.pullRequest aria-hidden className="size-3.5" />#{pullRequest.number}
          </span>
        ) : null}
        {activityAt ? (
          <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
            <RelativeTime timestamp={activityAt} />
          </span>
        ) : null}
      </Link>
    </li>
  );
}

function OverviewPanel(props: {
  readonly title: React.ReactNode;
  readonly action?: React.ReactNode;
  readonly children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 text-sm font-medium text-foreground">{props.title}</h2>
        {props.action}
      </div>
      <div className="rounded-lg border border-border px-3 py-2 text-sm">{props.children}</div>
    </section>
  );
}

function OpenPullRequestsPanel(props: { readonly entries: ReadonlyArray<OverviewThread> }) {
  return (
    <OverviewPanel title={<T>Open pull requests</T>}>
      {props.entries.length === 0 ? (
        <p className="text-muted-foreground">
          <T>No open pull requests.</T>
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {props.entries.map(({ thread, pullRequest }) => (
            <li key={scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))}>
              <a
                href={pullRequest!.url}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 items-center gap-1.5 hover:underline"
              >
                <PullRequestGlyph.pullRequest
                  aria-hidden
                  className="size-3.5 shrink-0 text-success"
                />
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  #{pullRequest!.number}
                </span>
                <span className="truncate">{pullRequest!.snapshot?.title ?? thread.title}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </OverviewPanel>
  );
}

function ScheduledTasksPanel(props: { readonly group: SidebarProjectSnapshot }) {
  const connectedIds = useConnectedEnvironmentIds();
  const environmentIds = [
    ...new Set(props.group.memberProjectRefs.map((ref) => ref.environmentId)),
  ].filter((environmentId) => connectedIds.includes(environmentId));
  const queries = useAtomValue(scheduledTasksAtom(environmentIdsKey(environmentIds)));
  const loading = queries.some((query) => query._tag === "Initial");
  const tasks = queries.flatMap((query, index): ReadonlyArray<ScheduledTask> => {
    const environmentId = environmentIds[index];
    const data = AsyncResult.getOrElse(query, () => null);
    if (!data) return [];
    return data.tasks.filter((task) =>
      props.group.memberProjectRefs.some(
        (ref) => ref.environmentId === environmentId && ref.projectId === task.projectId,
      ),
    );
  });
  return (
    <OverviewPanel
      title={<T>Scheduled tasks</T>}
      action={
        <Link
          to="/settings/scheduled-tasks"
          search={{ project: props.group.projectKey, machine: undefined }}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          <T>Manage</T>
        </Link>
      }
    >
      {tasks.length === 0 ? (
        <p className="text-muted-foreground">
          {loading ? <T>Loading…</T> : <T>No scheduled tasks in this project.</T>}
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {tasks.map((task) => (
            <li key={task.id} className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{task.title}</span>
              {!task.enabled ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  <T context="scheduled task state">Paused</T>
                </span>
              ) : task.nextRunAt ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  <RelativeTime timestamp={task.nextRunAt} />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </OverviewPanel>
  );
}

function CoordinatorPanel(props: { readonly group: SidebarProjectSnapshot }) {
  return (
    <OverviewPanel title={<T>Coordinator</T>}>
      <div className="flex flex-col items-start gap-2">
        <p className="text-muted-foreground">
          <T>A pinned thread that plans work and runs the other threads of this project.</T>
        </p>
        <ProjectCoordinatorControls projectRef={props.group.memberProjectRefs[0] ?? null} />
      </div>
    </OverviewPanel>
  );
}

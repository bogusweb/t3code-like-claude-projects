import { createFileRoute } from "@tanstack/react-router";

import { ProjectOverview } from "../components/ProjectOverview";

function ProjectOverviewRoute() {
  const { projectKey } = Route.useParams();
  return <ProjectOverview projectKey={projectKey} />;
}

export const Route = createFileRoute("/_chat/project-overview/$projectKey")({
  component: ProjectOverviewRoute,
});

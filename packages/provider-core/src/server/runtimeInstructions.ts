import type { AgentFeedbackMode } from "@t3tools/contracts";

import { projectCoordinatorInstructions } from "./orchestrationInstructions.ts";
import type { ProviderAdapterV2RuntimePolicy } from "./ProviderAdapter.ts";

/** None while agent feedback is off, so users who never opt in pay no context for it. */
const AGENT_FEEDBACK_INSTRUCTIONS = {
  off: "",
  "on-request": "Use `t3_feedback` only when the user asks you to send T3 feedback.",
  auto: "`t3_feedback` reports are wanted and cheap. Send one, then continue, when a T3 tool or `t3` command fails or gives a wrong result, the user corrects how you use T3 Code, or a T3 capability you looked for is missing. Once per problem; also when the user asks. Only about T3 Code, never the user's code or other tools.",
} satisfies Record<AgentFeedbackMode, string>;

/** Session-invariant; harnesses with a native system-prompt append can carry it once per session. */
export const PULL_REQUEST_LINKING_INSTRUCTIONS = `<pull_request_linking>
Link each PR you create, take over, or push to: link_pull_request, or link_pull_requests for several, full URL, every stack layer, as your next call. Host tools don't link for you. If linking fails, say so. Skip PRs you only read or review and PRs named only as background. Call watch_pull_request when asked to monitor or babysit, or when work you were asked to do, such as a merge, still waits on checks or reviews, even after an earlier unwatch. Finish any needed branch update and push first, then watch and end your turn. Otherwise act now or hand back. Delegated children never watch, even if the brief says babysit. After PR work, a child's last line is: PR <full URL>, head <SHA>, checks and reviews <state>. Links and watches persist across pushes. For PR waits, no sleep, loops, gh --watch, Monitor or ScheduleWakeup. Before handback, call unwatch_pull_request on any PR you watch. For PRs and their checks, prefer pull_request_* tools, ci_logs and ci_rerun over forge CLIs; if the user asks for a CLI, use it. pull_request_create links for you.
If available, call link_issue for each issue you take on or file, even via CLI; skip issues you only read.
</pull_request_linking>`;

/** Omit model and effort when the harness manages them dynamically. */
export function buildRuntimeInstructions(runtime: {
  readonly harness: string;
  readonly agentFeedback?: AgentFeedbackMode;
  readonly model?: string | undefined;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
  /** False when the session's system prompt already carries the linking instructions. */
  readonly pullRequestLinking?: boolean;
  /** Adds the folder list of a multi-folder thread and the project block. */
  readonly runtimePolicy?:
    | Pick<ProviderAdapterV2RuntimePolicy, "cwd" | "workspace" | "project">
    | undefined;
}): string {
  const harness = toSingleLine(runtime.harness);
  const model = toSingleLine(runtime.model ?? "");
  const modelName = toSingleLine(runtime.modelName ?? "");
  const effort = toSingleLine(runtime.reasoningEffort ?? "");
  const modelLabel =
    modelName && modelName !== model ? `${modelName} (model slug: ${model})` : model;
  const modelInfo = model && model !== "auto" && model !== "default" ? `, as ${modelLabel}` : "";
  const effortInfo = effort ? ` with ${effort} reasoning effort` : "";
  const runtimeInfo = `<runtime_info>In case you're asked: you are running in T3 Code through the ${harness} harness${modelInfo}${effortInfo}. No need to mention this otherwise. You can embed images, video, and audio using Markdown image syntax with absolute file paths. Link every other file you cite or produce by its absolute path, as in [http.ts:42](/abs/path/http.ts:42), so the user can open it in T3 Code's files viewer.</runtime_info>`;
  const feedbackLine = AGENT_FEEDBACK_INSTRUCTIONS[runtime.agentFeedback ?? "off"];
  const feedback = feedbackLine ? `\n${feedbackLine}` : "";
  const workspace =
    runtime.runtimePolicy === undefined ? "" : buildWorkspaceInstructions(runtime.runtimePolicy);
  const project =
    runtime.runtimePolicy === undefined ? "" : buildProjectInstructions(runtime.runtimePolicy);
  const linked =
    runtime.pullRequestLinking === false
      ? runtimeInfo
      : `${runtimeInfo}\n\n${PULL_REQUEST_LINKING_INSTRUCTIONS}`;
  return [linked + feedback, workspace, project].filter((part) => part !== "").join("\n\n");
}

// Instruction text is the user's; it must not close the blocks it is quoted in.
const PROJECT_BLOCK_TAG = /<(\/?)(project_context|project_instructions)/gi;

// Static, so it can sit in the project block without reloading threads when a note changes.
const PROJECT_MEMORY_RULES = [
  'Project memory: notes every thread of the project shares; this thread got their index at its start. Save one with the t3_project_context tool (action memory_save; find it with tool_search if your tools load on demand), or write memory/<slug>.md in the project home as "# Title", "> One sentence: what it covers and when to read it.", then the body. The server keeps memory/MEMORY.md; never edit it.',
  "- Save, without being asked: decisions and why, corrections from the user, requirements, pitfalls, and how the user wants work done.",
  "- Never save what the code or git history already shows, nor secrets, tokens or personal data.",
  "- One note per topic: change the existing note (memory_save with its slug) instead of adding another.",
  "- When the user asks you to remember or forget something, do it right away. A subagent only reads memory; it reports what to save.",
  "Reports, analyses and other results that do not belong in the repository go in files/ of the project home.",
].join("\n");

/** The project's home, memory rules and instructions, for every thread of a project. */
export function buildProjectInstructions(
  runtimePolicy: Pick<ProviderAdapterV2RuntimePolicy, "project">,
): string {
  const project = runtimePolicy.project;
  if (project === undefined) return "";
  const hasInstructions = project.instructions.trim() !== "";
  const block = [
    "<project_context>",
    hasInstructions
      ? "This thread belongs to a T3 Code project. The project instructions below apply to every thread of the project, alongside the repository's own instruction files such as AGENTS.md and CLAUDE.md. If they conflict, name the conflict and ask the user which to follow."
      : "This thread belongs to a T3 Code project.",
    `Project home, outside the repository: ${folderPath(project.home)}.${hasInstructions ? " Its INSTRUCTIONS.md holds these instructions; change it only when the user asks." : ""}`,
    PROJECT_MEMORY_RULES,
    ...(hasInstructions
      ? [
          "<project_instructions>",
          project.instructions.replaceAll(PROJECT_BLOCK_TAG, "‹$1$2"),
          "</project_instructions>",
        ]
      : []),
    "</project_context>",
  ].join("\n");
  const coordinator = projectCoordinatorInstructions(project).trim();
  return coordinator === "" ? block : `${block}\n\n${coordinator}`;
}

/** Splits text into pieces of at most `maxBytes` UTF-8 bytes, never inside a character. */
export function splitByUtf8Bytes(text: string, maxBytes: number): ReadonlyArray<string> {
  const pieces: Array<string> = [];
  let piece = "";
  let pieceBytes = 0;
  for (const char of text) {
    const charBytes = byteLength(char);
    if (pieceBytes + charBytes > maxBytes && piece !== "") {
      pieces.push(piece);
      piece = "";
      pieceBytes = 0;
    }
    piece += char;
    pieceBytes += charBytes;
  }
  if (piece !== "") pieces.push(piece);
  return pieces;
}

function toSingleLine(value: string): string {
  return value.replaceAll(/\s+/g, " ").trim();
}

// Codex truncates context entries over 4,000 bytes, and this block is sent as its own entry.
const WORKSPACE_INSTRUCTIONS_MAX_BYTES = 3_600;
const FOLDER_NAME_MAX_LENGTH = 64;
// Control characters and Unicode line separators would let a name or path add lines.
const LINE_BREAKING = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const textEncoder = new TextEncoder();

const byteLength = (value: string) => textEncoder.encode(value).length;

/** Names come from users and disk; keep each one a short label that cannot close the block. */
function folderLabel(name: string): string {
  const label = Array.from(
    name.replaceAll(LINE_BREAKING, " ").replaceAll(/[<>`]/g, " ").replaceAll(/\s+/g, " ").trim(),
  );
  if (label.length === 0) return "folder";
  return label.length > FOLDER_NAME_MAX_LENGTH
    ? `${label.slice(0, FOLDER_NAME_MAX_LENGTH - 1).join("")}…`
    : label.join("");
}

const folderPath = (value: string) =>
  value.replaceAll(LINE_BREAKING, "?").replaceAll("<", "‹").replaceAll(">", "›");

/** Lists a multi-folder thread's folders. Empty for single-folder threads, so their text is unchanged. */
export function buildWorkspaceInstructions(
  runtimePolicy: Pick<ProviderAdapterV2RuntimePolicy, "cwd" | "workspace">,
): string {
  const workspace = runtimePolicy.workspace;
  if (workspace === undefined || workspace.folders.length === 0) return "";
  const head = [
    "<workspace_folders>",
    "This project spans several folders. Each Git repository has its own history and branches: run Git commands inside the repository you change, and commit each one separately.",
    ...(runtimePolicy.cwd === null
      ? []
      : [`- Your working directory: ${folderPath(runtimePolicy.cwd)}`]),
  ];
  const tail = ["</workspace_folders>"];
  const entries = workspace.folders.map(
    (folder) =>
      `- ${folderLabel(folder.name)} (${folder.isGitRepository ? "Git repository" : "folder"}): ${folderPath(folder.path)}`,
  );
  // Reserve room for the line that counts folders left out.
  let budget = WORKSPACE_INSTRUCTIONS_MAX_BYTES - byteLength([...head, ...tail].join("\n")) - 32;
  const shown: Array<string> = [];
  for (const entry of entries) {
    budget -= byteLength(entry) + 1;
    if (budget < 0) break;
    shown.push(entry);
  }
  const hidden = entries.length - shown.length;
  return [...head, ...shown, ...(hidden > 0 ? [`- Not listed: ${hidden} more`] : []), ...tail].join(
    "\n",
  );
}

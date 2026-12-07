# Project overview

A project's overview shows what needs attention across all of its threads, without opening them one by one.

## Open it

- **Sidebar**: Hover a project in the project filter and click the overview icon, or right-click a project folder or thread and choose **Project overview**.
- **Command palette** (`mod+k`): Run **Open project overview**.
- **Shortcut**: `mod+alt+o` opens the overview of the current thread's project.
- **Thread menu**: Choose **Project overview** to go from a thread to its project. Click any thread on the overview to go back.

Links to `/projects/<project>` open the overview. Project settings stay one click away from its header.

## Groups

Every thread of the project sits in exactly one group. Empty groups are hidden.

- **Waiting on you**: The agent needs an approval or an answer, a guest sent a request, or the run failed or hit a usage limit.
- **Working**: A turn is starting, running, or waiting on another thread.
- **Ready for review**: The thread is idle and its pull request is open but not approved.
- **Landing**: The thread's pull request is approved.
- **Idle**: Nothing is running and there is no open pull request.
- **Resolved**: The thread is settled, by hand, after its pull request merged, or after a period without activity.

Things to know:

- A thread that needs you stays in **Waiting on you** even when its pull request is approved, and a running thread stays in **Working**.
- Subagents are not listed; they show up under the thread that started them.
- Older resolved threads load on demand with **Show more**, the same way the sidebar's Settled shelf does.
- A project that exists on several machines shows the threads of every connected machine.
- The overview is available on web and desktop. The mobile apps do not have it yet.

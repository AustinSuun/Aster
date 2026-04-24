# Aster Codex-First Multi-Agent Workspace Design

Date: 2026-04-24
Status: Draft for user review

## 1. Purpose

Aster v1 is a local web workspace for multi-agent code engineering collaboration. It uses the open-source Codex CLI as the real execution engine and adds orchestration, workspace isolation, task state, artifact collection, merge governance, and UI visibility around it.

The first product goal is to make this loop work end to end:

1. A user enters a code engineering goal.
2. Planner breaks the goal into scoped tasks.
3. Reviewer checks task boundaries and risk.
4. Ops creates isolated workspaces and dispatches multiple Codex workers.
5. Workers run in parallel and return `diff + summary + verification result`.
6. Reviewer and Ops decide whether to apply, reject, or redispatch work.
7. The UI shows the run, tasks, agents, artifacts, conflicts, and merge decisions.

The system is designed as a phased plan from `M0` through `M4`. All milestones remain in scope, but implementation should advance one milestone at a time.

## 2. Design Constraints

- Aster v1 is a single-user local web service with a browser UI.
- Codex CLI is the only real execution engine in v1.
- Other CLI engines get an interface boundary only, not production support.
- Planner and Reviewer are Codex agents.
- Ops is a deterministic system service, not an agent.
- Code tasks use `git worktree` when the target is a Git repository.
- Non-code or non-Git tasks may use temporary directory copies.
- State is stored as file-based JSONL event logs in v1.
- The event log is the source of truth; object state is derived from events.
- Workers do not write directly to the main workspace.
- Workers return artifacts; Ops performs final application to the main workspace.
- Users can talk to the management layer and to individual workers.
- Any user change sent directly to a worker must be recorded back into the run event stream.

## 3. External Framework Research

Aster should not directly clone a single existing multi-agent framework. It should combine the parts that match the product goal.

Reference points:

- LangGraph: useful as a design reference for long-running, stateful, recoverable agent orchestration and human-in-the-loop control.
- CrewAI: useful as a design reference for role-based collaboration and separating role collaboration from flow control.
- MetaGPT: useful as a design reference for software-team role language, such as planner, reviewer, and engineer-like worker roles.
- OpenHands: useful as a design reference for local coding-agent runtime, a web API layer, and a browser UI.
- MCP: useful as the standard tool integration layer exposed through Codex and future engines.
- Agent Skills: useful as the skill packaging model that Aster should preserve rather than replace.

The decision for v1 is to implement Aster's own core orchestration around Codex CLI, while borrowing architecture patterns from those projects.

## 4. System Architecture

Aster has four layers.

### 4.1 Web Workspace

The Web workspace is the user-facing local browser app. It has three primary views:

- Overview view: global run state, all agents, current conflicts, warnings, merge queue, and worker load.
- Run view: one run's goal, task graph, management discussion, worker panels, artifacts, validations, and merge decisions.
- Conversation view: focused chat with the management layer or a single worker.

The default working surface should be the Run view because it best represents the actual code collaboration loop.

### 4.2 Aster Orchestration Layer

This layer is owned by Aster. It contains:

- Ops service
- Run state machine
- Task graph
- File event log
- Agent registry
- Workspace registry
- Permission policy selection
- Artifact collector
- Conflict detector
- Merge executor
- Recovery coordinator

Ops is deterministic. It creates workspaces, dispatches Codex sessions, records events, applies patches, runs verification, and decides when a run needs user attention.

### 4.3 Codex Runtime Layer

This layer adapts Aster tasks into real Codex CLI sessions.

The v1 implementation is `CodexAdapter`.

Responsibilities:

- Start Codex sessions with the correct workspace root.
- Resume or close sessions when possible.
- Pass task instructions and role context.
- Select sandbox and approval settings by task risk.
- Preserve Codex-native MCP, plugin, skill, and approval behavior.
- Capture stdout, JSONL events where available, final messages, diffs, summaries, and verification results.

The adapter must remain thin. Aster should benefit from upstream Codex CLI improvements instead of duplicating Codex internals.

### 4.4 External Environment

The external environment includes:

- Git repositories
- Git worktrees
- temporary task copies
- MCP servers
- Agent Skills
- build, test, lint, and validation commands
- the user's local shell and filesystem

## 5. Management Model

Aster v1 uses a fixed management committee with clear responsibilities.

### Planner

Planner is a Codex agent. It:

- interprets the user goal
- creates the task graph
- proposes file and directory ownership boundaries
- recommends worker count and task order
- identifies expected artifacts and validation commands

### Reviewer

Reviewer is a Codex agent. It:

- reviews Planner's task graph
- checks ownership overlap and risk
- reviews worker artifacts
- checks diffs, summaries, and verification results
- recommends apply, reject, or redispatch decisions

### Ops

Ops is a deterministic service. It:

- owns the run state machine
- records events
- creates workspaces
- starts and supervises Codex processes
- enforces permission policies
- applies patches
- runs final verification
- marks runs as complete, failed, or needing attention

### Discussion Mode

The default flow is ordered:

1. Planner proposes.
2. Reviewer reviews.
3. Ops dispatches.
4. Workers execute.
5. Reviewer reviews artifacts.
6. Ops applies and verifies.

Parallel Planner and Reviewer discussion is allowed when a task is high risk, conflicted, or blocked.

## 6. Worker Execution Model

Each worker is a real Codex CLI session.

For code tasks in Git repositories:

- Ops creates a dedicated `git worktree`.
- The worker receives only its task, ownership paths, validation commands, and relevant context.
- The worker may edit files only inside its assigned workspace.
- The worker produces artifacts rather than writing to the main workspace.

Worker output protocol:

- patch or diff
- result summary
- changed files
- validation commands run
- validation status and output summary
- risks or unresolved questions

If the user directly talks to a worker, the message becomes a `message.appended` event and any task change becomes a `task.updated` event.

## 7. Merge Model

Aster v1 uses artifact-driven merging.

The default path:

1. Worker submits an artifact bundle.
2. Ops stores the artifact.
3. Reviewer reviews the artifact.
4. Ops attempts to apply the patch to the main workspace.
5. Ops runs final verification.
6. Ops records a merge decision.

Merge decisions:

- `apply`: artifact was applied and verification passed.
- `reject`: artifact was not applied or was reverted.
- `redispatch`: a follow-up task is needed.

If patches conflict, Ops records the conflict and creates or requests a merge-fix task. If verification fails after a patch applies cleanly, Reviewer decides whether to revert, patch forward, or redispatch.

Workers never receive final merge authority.

## 8. Event Log And Data Model

V1 uses JSONL event logs. Events are append-only.

Core event groups:

- Run lifecycle: `run.created`, `run.updated`, `run.completed`, `run.failed`, `run.needs_attention`
- Task lifecycle: `task.proposed`, `task.approved`, `task.updated`, `task.dispatched`, `task.failed`, `task.completed`
- Agent lifecycle: `agent.spawned`, `agent.resumed`, `agent.interrupted`, `agent.closed`
- Workspace lifecycle: `workspace.created`, `workspace.ready`, `workspace.cleaned`
- Message stream: `message.appended`
- Artifact lifecycle: `artifact.submitted`, `artifact.reviewed`
- Validation: `validation.started`, `validation.completed`
- Merge: `merge.proposed`, `merge.applied`, `merge.rejected`, `merge.redispatched`

Core objects derived from events:

- Run
- Task
- Agent Session
- Workspace
- Artifact
- Merge Decision

Important relationships:

- One Run has many Tasks.
- One Task has one primary Agent Session in v1.
- One Agent Session has one Workspace.
- One Task can submit many Artifacts.
- One Artifact should receive one Merge Decision.

Example event:

```json
{
  "ts": "2026-04-24T11:20:10Z",
  "type": "task.dispatched",
  "run_id": "run_014",
  "task_id": "task_auth_refactor",
  "agent_id": "worker_b",
  "workspace_id": "ws_b_014",
  "payload": {
    "owner_paths": ["src/auth/", "tests/auth/"],
    "approval_policy": "task-tiered",
    "sandbox_mode": "workspace-write"
  }
}
```

## 9. Permission And Safety Model

Permissions are task-level.

Suggested v1 tiers:

- Conservative: workspace write access, approval required for risky commands.
- Auto low-risk: known safe read, test, lint, and build commands may run without interruption.
- Escalated: destructive actions, network access, broad filesystem access, and high-risk Git operations require explicit approval.

Safety rules:

- No worker writes directly to the main workspace.
- No worker has final merge authority.
- Ops records all user intervention in the event log.
- Runs with repeated failures become `needs_attention`.
- Conflict-heavy runs should be re-planned instead of forced through.

## 10. Error Handling And Recovery

Error levels:

- Task error: one worker fails or produces invalid output.
- Merge error: patch conflict, verification failure, or incompatible artifacts.
- Run error: management flow stalls or too many task failures accumulate.
- System error: Codex session failure, worktree failure, or log write failure.

Recovery rules:

- Ops can rebuild current state by replaying the event log.
- Ops should recover from stable points such as `task.dispatched`, `agent.spawned`, `artifact.submitted`, and `merge.proposed`.
- If a Codex session can be resumed, Ops resumes it.
- If a session cannot be resumed, Ops starts a new session and reinjects the latest stable task context.
- If merge validation fails, Reviewer decides whether to revert, patch forward, or redispatch.

## 11. UI Information Architecture

Aster uses one workspace with three views.

### Overview View

Answers:

- Which runs are active?
- Which runs are blocked?
- Which agents are busy?
- Which conflicts or merge decisions need attention?

This view should summarize rather than show full conversations.

### Run View

Answers:

- What is this run trying to achieve?
- How was the task graph created?
- Which workers are executing which scopes?
- What artifacts have been returned?
- What did Reviewer decide?
- What did Ops merge and verify?

This is the default v1 working view.

### Conversation View

Answers:

- What did this agent say?
- What instruction did the user add?
- How did that instruction change the task or run?

Conversation view supports talking to management agents and individual workers.

## 12. Milestones

All milestones remain in scope and should be implemented sequentially.

### M0 Runtime Foundation

- Start one `codex exec` session.
- Create an isolated workspace.
- Capture output.
- Produce an artifact bundle.
- Write event logs.

### M1 Single Worker Loop

- Create one run and one task.
- Dispatch one worker.
- Collect diff, summary, and verification.
- Apply or reject one artifact.
- Show the result in the Run view.

### M2 Management Loop

- Add Planner.
- Add Reviewer.
- Support task graph creation and pre-review.
- Support artifact review.
- Support redispatch after failure.

### M3 Parallel Worker Loop

- Dispatch multiple workers.
- Enforce ownership path declarations.
- Detect overlapping changes.
- Support merge-fix tasks.
- Show global state in Overview view.

### M4 Conversation Intervention Loop

- Chat with management agents.
- Chat with individual workers.
- Convert direct worker instructions into event-log-backed task updates.
- Show conversation impact in the Run view.

## 13. V1 Acceptance Criteria

Aster v1 is successful when it can:

- Run against a real Git code repository.
- Dispatch at least two Codex workers in parallel.
- Keep workers isolated in separate workspaces.
- Collect `diff + summary + verification result`.
- Apply at least one artifact successfully.
- Detect at least one conflict or validation failure.
- Redispatch at least one follow-up task.
- Show run, task, agent, workspace, artifact, and merge decision state in the UI.
- Recover a run from event logs after process restart.

## 14. Out Of Scope For V1

- Multi-human collaboration.
- Production auth and organization roles.
- Cloud execution.
- Non-Codex real engine support.
- Plugin marketplace.
- Skill marketplace.
- Full database-backed event store.
- Document-only workflow as the primary loop.
- General-purpose task automation as the primary loop.

## 15. Implementation Direction

The implementation should start with the smallest useful vertical slice:

1. Build event logging and run/task state projection.
2. Implement `CodexAdapter` for one worker.
3. Implement workspace creation for Git worktrees.
4. Implement artifact collection.
5. Implement patch application and validation.
6. Add Planner and Reviewer.
7. Add parallel dispatch.
8. Add the three-view UI.
9. Add conversation intervention.

This keeps the architecture aligned with the full product direction while still allowing each milestone to produce a testable system.

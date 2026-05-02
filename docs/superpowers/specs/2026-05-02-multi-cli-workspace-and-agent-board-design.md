# Aster Multi-CLI Workspace And Agent Board Design

Date: 2026-05-02
Status: Post-v1 backlog design for later review

## 1. Summary

This design extends Aster from a Codex-first single-run collaboration workspace into a broader multi-project engineering workbench.

The new direction keeps Aster's core differentiation in orchestration, visibility, and execution governance, while expanding the product in four ways:

1. Support multiple native AI CLI tools instead of only Codex CLI.
2. Support parallel management of multiple projects instead of showing one project at a time.
3. Support two collaboration modes inside each project:
   - a single conversational agent
   - an agent team
4. Add a team visualization layer made of:
   - a team control console for agents, tasks, and execution state
   - a lightweight interactive board for idea rehearsal, discussion, and selective handoff into execution

The board is not a generic drawing feature. Its purpose is to improve information transfer quality between humans and agents, reduce coordination loss, and make ideas easier to turn into tasks.

## 1.1 Adoption Timing

This document is intentionally recorded as a post-v1 direction rather than current in-scope implementation work.

The plan is:

- finish the current v1 implementation first
- collect the real shortcomings, friction points, and structural limits discovered during v1
- revisit this design together with those v1 issues
- decide which parts should become the next implementation slice

## 2. Confirmed Product Decisions

- Aster should preserve the native behavior of upstream CLI tools rather than proxying or rewriting their core interaction model.
- Aster should manage multiple projects in parallel.
- Each project should support either a single agent conversation mode or an agent team mode.
- Agent team execution logic remains part of the ongoing first-version implementation.
- Aster needs a team-level visual console that shows all agents, tasks, and current status.
- Aster needs a lightweight interactive board for discussion, planning rehearsal, and idea organization.
- The board should help discussion first, but should also support handing selected items to agents for execution.
- The board should be understandable and editable by both humans and agents.
- For agent reliability, the board should use structured objects as the source of truth and visual layout as the presentation layer.
- `tldraw` is technically attractive, but Aster should not hard-wire the product to a renderer whose production licensing may constrain public or commercial distribution.

## 3. Goals

- Make Aster a unified workspace for multiple AI coding CLIs across multiple projects.
- Keep raw CLI workflows usable for users who want direct terminal control.
- Add higher-level orchestration and visibility on top of those native CLI sessions.
- Let each project evolve from simple conversation into coordinated team execution.
- Give users a shared visual surface where ideas, decisions, task plans, and team state can live together.
- Allow the board to improve execution readiness without turning it into an unconstrained freeform canvas.

## 4. Non-Goals For This Design Slice

- Replacing upstream CLI interfaces with a custom terminal protocol.
- Making every board action automatically mutate task state.
- Building a full general-purpose diagramming suite with complete BPMN, UML, or enterprise template coverage.
- Locking the board implementation to a single rendering engine before licensing and distribution constraints are resolved.

## 5. Product Model

### 5.1 Workspace Level

The top-level Aster product becomes a multi-project workspace.

Workspace responsibilities:

- show all registered projects
- show which CLI sessions are active inside each project
- show project health, attention state, and recent activity
- let the user jump between projects without collapsing ongoing work
- let multiple projects run in parallel

This shifts Aster from a run-first surface to a workspace-first surface.

### 5.2 Project Level

Each project has its own collaboration surface and can operate in one of two modes:

- `solo mode`
  - one primary conversational agent
- `team mode`
  - a management layer plus one or more workers

Users can start in solo mode and later create a team when the work becomes larger or more parallelizable.

### 5.3 Team Visualization Layer

Each project in team mode gets two related surfaces:

- `team console`
  - operational view of agents, tasks, queues, ownership, artifacts, approvals, and blocked work
- `board`
  - lightweight interactive surface for ideas, options, task breakdowns, discussion anchors, and selective execution handoff

The console is for operational clarity. The board is for collaborative thinking.

## 6. Architecture Approaches

### Approach A: Renderer-First Board With `tldraw`

Use `tldraw` as the board core from the beginning and define Aster objects inside it.

Advantages:

- strong collaboration and programmable canvas model
- good support for custom shapes and agent-oriented experiments
- strong visual interaction potential

Tradeoffs:

- current production licensing adds commercial and distribution constraints
- native support for standard flowchart and domain diagram systems is limited
- risk of coupling product semantics to one board engine too early

### Approach B: Renderer-First Board With `Excalidraw`

Use `Excalidraw` as the board core from the beginning and layer Aster semantics on top.

Advantages:

- permissive MIT licensing
- easy embedding
- simpler path for public distribution and commercialization

Tradeoffs:

- weaker as an extensible programmable board platform than `tldraw`
- less natural fit for advanced custom board behavior
- may require more Aster-owned logic for higher-order interactions

### Approach C: Aster-Owned `BoardAdapter` With Structured Board Model

Create an Aster board domain model first, then render it through a pluggable board adapter. A renderer such as `tldraw` or `Excalidraw` becomes an implementation detail instead of the product definition.

Advantages:

- protects Aster from renderer lock-in
- keeps product semantics under Aster's control
- allows licensing and distribution decisions to evolve without rewriting the board model
- best fit for human-agent collaboration because structured objects remain stable across renderers

Tradeoffs:

- more upfront architecture work
- slightly slower prototype path than directly embedding one board engine

### Recommendation

Approach C is the best fit.

Aster should define its own structured board model, execution hooks, and object bindings first. A renderer can then be chosen per phase:

- prototype phase
  - `tldraw` can be evaluated because of its stronger canvas behavior
- public product phase
  - the default renderer should remain replaceable until licensing and commercial constraints are resolved

## 7. Recommended Design

### 7.1 CLI Adapter Layer

Aster should evolve from a single `CodexAdapter` into a broader engine adapter layer.

The product goal is not to normalize away the CLI differences. The goal is to preserve native sessions while giving Aster enough metadata and control to manage them coherently.

Responsibilities of each CLI adapter:

- launch the native CLI in a project-scoped workspace
- expose session identity and state
- capture summaries, artifacts, and lifecycle signals where possible
- preserve native terminal behavior
- declare capability differences, such as:
  - resumable sessions
  - structured output support
  - approval hooks
  - diff or patch capture

Expected initial engines:

- `Codex CLI`
- `Claude Code`
- `Gemini CLI`

### 7.2 Multi-Project Workspace Model

Aster should add a project registry above runs.

Core workspace objects:

- `Project`
- `ProjectSession`
- `CliTerminal`
- `Run`
- `Task`
- `AgentSession`
- `Artifact`

One project can contain:

- many terminal sessions
- many runs over time
- one active collaboration surface

The workspace homepage should answer:

- what projects are active
- which projects need attention
- what engines are currently running
- where the user should go next

### 7.3 Project Collaboration Modes

Within each project:

- `solo mode`
  - one conversational agent tied to a selected engine
- `team mode`
  - planner, reviewer, workers, and their execution state

Mode changes should not destroy context. A project can begin as a direct CLI conversation and later become an orchestrated team run.

### 7.4 Team Console

The team console is the operational dashboard for project execution.

It should show:

- all active and recent agents
- all active and recent tasks
- current task ownership boundaries
- waiting, running, blocked, completed, and failed work
- pending approvals
- recent messages and wake events
- submitted artifacts and merge status

Recommended visual model:

- agent lane or grid
- task queue or swimlane
- blockers and approvals as first-class status objects
- direct jump from agent to task, task to artifact, and artifact to merge decision

### 7.5 Board Domain Model

The board should use structured objects instead of raw freeform canvas state as its source of truth.

Recommended first object set:

- `IdeaCard`
  - a proposal, concern, open question, or possible direction
- `TaskCard`
  - a candidate or existing task, optionally bound to `task_id`
- `AgentCard`
  - a visible representation of one agent or team role
- `DecisionCard`
  - an approved, rejected, or pending decision
- `NoteCard`
  - freeform short note
- `Group`
  - logical clustering
- `Link`
  - relationship between two objects

Recommended board bindings:

- board object to `run_id`
- board object to `task_id`
- board object to `agent_id`
- board object to message thread
- board object to execution request

This lets agents reason over explicit objects instead of inferring semantics from arbitrary rectangles.

### 7.6 Board Interaction Model

The board should remain lightweight.

Allowed first-phase interactions:

- create, move, resize, label, and group cards
- connect cards with labeled links
- tag cards with status or intent
- mark one or more cards as ready for execution
- send selected cards to a target agent or team

The board should not directly mutate task state by default. The safe path is:

1. user or agent prepares board objects
2. selected objects generate an execution request
3. Aster routes that request to the relevant agent or management flow
4. resulting tasks or updates are recorded in the normal event model

This keeps the board useful without making it an unsafe write path.

### 7.7 Renderer Strategy

Aster should separate:

- board semantics
- board storage
- board execution hooks
- board rendering

Recommended near-term rule:

- treat `tldraw` as a promising prototype renderer
- do not make it the only supported path while commercialization and public distribution remain requirements
- keep a renderer adapter boundary so `Excalidraw` or another implementation can replace it if needed

## 8. Event And Data Model Extensions

The existing run-centric event model should be extended upward and sideways.

New event families should include:

- `project.registered`
- `project.updated`
- `project.activated`
- `terminal.opened`
- `terminal.closed`
- `terminal.state_changed`
- `team.created`
- `team.updated`
- `board.object.upserted`
- `board.object.removed`
- `board.link.upserted`
- `board.execution.requested`
- `board.execution.routed`
- `board.execution.completed`

Important rule:

- board interactions should create explicit events
- task mutations should still happen through reviewable workflow events

## 9. UX Surface Proposal

Recommended primary surfaces:

- `Workspace`
  - multi-project overview
- `Project`
  - project home and activity
- `Team Console`
  - execution operations
- `Board`
  - discussion and planning canvas
- `Conversation`
  - focused chat with one agent, one team thread, or management
- `Terminals`
  - native CLI sessions by project

This is the key shift:

- current Aster mostly centers the run
- future Aster should center the workspace and project
- the run becomes one important execution object inside the project

## 10. Risks And Open Questions

- `tldraw` is strong technically but introduces production licensing considerations for public and commercial deployment.
- `Excalidraw` is easier to distribute but may be less suitable for advanced structured board behavior.
- If board interactions are too freeform, agents will struggle to interpret them consistently.
- If board interactions are too rigid, humans will stop using the board for real discussion.
- Multi-project support adds a top-level information architecture change that is larger than a normal feature addition.

## 11. Recommended Delivery Sequence

1. Add project registry and multi-project navigation.
2. Generalize the engine adapter layer beyond Codex-only execution.
3. Add project-level collaboration mode selection: solo or team.
4. Build the team console as the first project-level operational visualization.
5. Introduce the structured board model and event types.
6. Add the first board renderer behind a renderer adapter.
7. Add execution handoff from selected board objects into the team workflow.

## 12. Decision Summary

Aster should evolve into a multi-project, multi-CLI engineering workspace with project-level solo and team collaboration modes.

The most important new capability is not simply "a whiteboard." It is a structured collaboration surface that lets humans and agents think together, preserve context, and hand ideas into execution safely.

The board should therefore be designed as:

- structure-first
- visually expressive
- lightly interactive
- execution-adjacent, but not execution-unsafe
- renderer-independent at the architecture level

# Aster Agent Chat And Wake Design

## 1. Summary

This design adds run-scoped agent communication to Aster. Agents, users, and management agents can exchange messages inside a single run, and selected messages can produce explicit wake requests that resume or start target agents. Chat and wake are intentionally modeled as separate event streams so that conversation, routing, approval, and execution remain auditable.

The first implementation slice is `M4a`: chat, wake queue, management approval, and UI visibility. It does not yet inject messages into a live running Codex CLI session.

## 2. Confirmed Product Decisions

- Communication is scoped to a single `run_id`.
- Agents inside the same run can chat with each other.
- Both direct messages and task group chats are supported.
- Private wake intent should rely on explicit `@agent` mentions whenever possible.
- Messages without `@agent` can still be posted into task or run channels, but they do not trigger direct wake.
- Wake handling uses a two-stage model:
  - ordinary collaboration can enter an auto-routable wake path
  - structural changes are escalated to management for review
- Default visibility is open to the user, but management-only channels are allowed.
- Private messages may wake immediately after routing if the rule engine allows it.
- Group messages enter a queue and do not directly wake multiple agents.
- Certain messages may request task changes, but chat does not directly mutate task state. It first creates a reviewable task update request.

## 3. Goals

- Make Aster feel like a collaboration tool rather than a one-shot task launcher.
- Let agents coordinate with each other inside a run.
- Preserve deterministic, replayable event logs.
- Separate "someone said something" from "the system decided to wake someone".
- Give management agents a queue of actionable wake and task-change decisions.
- Show communication impact in the UI without turning the product into a generic chat application.

## 4. Non-Goals For M4a

- Cross-run communication.
- Automatic target guessing when a message does not mention a target.
- Bulk wake of multiple workers from one group message.
- Fully persistent channel metadata tables.
- Real-time stdin injection into a currently running Codex CLI process.
- Rich permissions beyond the basic distinction between public and management-only visibility.

## 5. Terminology

- `Run`: one overall objective and its execution context.
- `Channel`: a derived conversation surface inside a run.
- `DM`: a direct message thread between a sender and one explicit target agent.
- `Task channel`: a group conversation anchored to one `task_id`.
- `Run channel`: a run-wide public conversation.
- `Management channel`: a management-only thread used for structural changes and internal review.
- `Wake request`: a structured request created from a message that may lead to an agent being resumed or spawned.

## 6. Event Model

### 6.1 Extend Event Types

Add the following event types to the event log:

- `wake.requested`
- `wake.routed`
- `wake.approved`
- `wake.rejected`
- `wake.executed`

The existing `message.appended` event remains the source of truth for chat messages.

### 6.2 Extend Event Envelope

Extend `AsterEvent` with these optional top-level identifiers:

- `message_id?: string`
- `wake_id?: string`

This keeps message and wake entities addressable without overloading `decision_id`.

### 6.3 Message Event Shape

`message.appended` keeps the current top-level run/task/agent associations and expands `payload` to:

- `content: string`
- `source: "user" | "agent" | "manager"`
- `channel_kind: "dm" | "task" | "run" | "management"`
- `visibility: "public" | "management"`
- `mentions: string[]`
- `intent: "chat" | "collaborate" | "structure_change" | "task_update_request"`
- `thread_id: string`

Message rules:

- Every message belongs to one `run_id`.
- `task_id` is optional and anchors task-group context when present.
- `agent_id` identifies the sender when the sender is an agent.
- `message_id` is always present for `message.appended`.

### 6.4 Wake Event Shape

Wake events use `wake_id` as the stable identifier.

Shared `payload` fields across wake events:

- `source_message_id: string`
- `source_channel_kind: "dm" | "task" | "run" | "management"`
- `source_agent_id?: string`
- `target_agent_id: string`
- `intent: "collaborate" | "structure_change" | "task_update_request"`
- `route: "auto" | "management"`
- `reason: string`

Additional event-specific payload fields:

- `wake.routed`
  - `status: "approved" | "pending_management" | "rejected"`
- `wake.approved`
  - `approver_agent_id?: string`
- `wake.rejected`
  - `reject_reason: string`
- `wake.executed`
  - `execution_mode: "spawned" | "resumed"`

## 7. Channel Model

M4a does not add a dedicated channel table. Channels are derived from message fields.

Supported channel kinds:

- `dm`
  - private message between sender and one mentioned target agent
- `task`
  - group conversation anchored to one `task_id`
- `run`
  - run-wide public conversation
- `management`
  - management-only discussion channel

Thread identity rules:

- DM thread id: deterministic pair of sender and target inside the run
- Task thread id: `task:<task_id>`
- Run thread id: `run:<run_id>`
- Management thread id: `management:<run_id>` or `management:<task_id>` depending on escalation target

## 8. Routing Semantics

### 8.1 Basic Parsing

The message routing layer parses:

- explicit `@agent_id` mentions
- inferred channel target from UI context
- explicit `intent`

If a message contains no explicit `@agent_id`:

- task context message -> `task` channel
- no task context -> `run` channel
- no direct wake request is created

### 8.2 Direct Message Rules

A message becomes a DM when:

- it contains one explicit target mention
- the UI context is a DM thread

DM wake behavior:

- `intent=collaborate`
  - route can be `auto`
- `intent=structure_change`
  - route must be `management`
- `intent=task_update_request`
  - route must be `management`

### 8.3 Group Message Rules

Task or run group messages:

- can mention zero or more agents
- remain visible in the group thread
- never directly wake multiple agents

If a group message includes one or more `@agent` mentions:

- create one wake request per explicitly mentioned target
- all such requests default to `pending_management` in M4a

### 8.4 Visibility Rules

- `visibility=public`
  - visible to the user and to agents with access to the run
- `visibility=management`
  - visible to management agents and to the user in a management-only UI section
  - not shown as a normal worker conversation thread

## 9. Wake State Machine

Wake request states:

- `requested`
- `routed`
- `pending_management`
- `approved`
- `rejected`
- `executed`
- `expired`

Lifecycle:

1. `message.appended`
2. `wake.requested`
3. `wake.routed`
4. one of:
   - `wake.approved`
   - `wake.rejected`
   - implicit pending state through `wake.routed` payload
5. `wake.executed` if approved and actionable

Special case:

- if target agent is already running, reject with reason `already_running`
- do not write a no-op execution event for M4a

## 10. Management Decision Flow

Management should not inspect raw chat logs to make wake decisions. It should receive queue items derived from wake requests.

Each pending item contains:

- source message preview
- run id
- task id when present
- sender
- target agent
- intent
- route reason
- recommended action

Management actions in M4a:

- approve wake
- reject wake
- convert to task update request
- escalate to management discussion

These actions translate into explicit events. No management action mutates task state silently.

## 11. Task Update Request Semantics

Messages with `intent=task_update_request` do not directly write `task.updated`.

Flow:

1. append the message
2. create a routed wake/task-change request
3. management approves or rejects
4. only after approval does Aster emit:
   - `task.updated`, or
   - `task.proposed` for a follow-up task

This preserves traceability and prevents casual chat from mutating execution state.

## 12. UI Design

### 12.1 Conversation View

Upgrade the conversation view to a three-column collaboration layout:

- left rail: channel list
  - run public channel
  - management channel
  - task channels
  - DM threads
- center: active conversation thread
- right rail: context and actions
  - participants
  - current target status
  - wake request status
  - task-change actions

### 12.2 Wake Feedback In Chat

Messages that create wake requests display lightweight status badges:

- sent
- routed
- pending management
- approved
- rejected
- executed
- ignored because already running

Group messages may show an aggregated indicator such as:

- `generated 1 pending wake request`

### 12.3 Overview And Run Views

Overview view additions:

- pending wake queue summary
- management-only decision count

Run view additions:

- conversation impact summary
- recent wake decisions
- pending task update requests

### 12.4 Visibility In The UI

Default user visibility:

- all public channels
- management channels in a dedicated section

Future worker-facing views may restrict channels, but user-facing UI in M4a stays transparent by default.

## 13. API Surface

Extend the HTTP API with endpoints for:

- listing channels for a run
- listing messages for a run or thread
- posting a message with:
  - content
  - task context
  - mentions
  - intent
  - visibility
- listing wake requests
- approving a wake request
- rejecting a wake request
- converting a wake/message request into a task update request

The API should not expose raw guess-based wake behavior. All wake transitions must be explicit.

## 14. Server Components

Add a server-side `wake-service` responsible for:

- parsing mentions
- deriving channel kind
- validating same-run boundaries
- producing `wake.requested`
- applying routing rules
- producing approval / rejection / execution events

This service is separate from the existing HTTP route layer and separate from the current `OpsService`.

## 15. Projected State

Extend projected run state with:

- `messages: Record<string, MessageState>`
- `threads: Record<string, ThreadState>`
- `wakeRequests: Record<string, WakeRequestState>`

`WakeRequestState` should include:

- `id`
- `run_id`
- `task_id?`
- `source_message_id`
- `target_agent_id`
- `intent`
- `status`
- `route`
- `reason`
- `updated_at`

## 16. Acceptance Criteria For M4a

M4a is successful when Aster can:

- append run-scoped DM and group messages
- parse explicit `@agent` mentions
- derive channel kind correctly
- create wake requests from eligible messages
- auto-route ordinary collaboration DMs
- escalate structural changes to management
- queue group wake requests instead of waking immediately
- let management approve or reject wake requests
- show wake status in the UI
- preserve all of the above in the event log and projected state

## 17. Implementation Order

1. Extend event types and projected state.
2. Add wake service and unit tests.
3. Add HTTP endpoints for messages and wake decisions.
4. Upgrade web state models and conversation UI.
5. Add pending wake cards to overview/run views.
6. Connect approved wake execution to agent resume/spawn behavior in a follow-up slice.

## 18. Deferred Follow-Up

After M4a is stable, the next slice should connect approved wake requests to actual live Codex session control:

- resume a paused agent session when available
- otherwise create a new execution session
- eventually support feeding queued messages into live session orchestration

That live-session bridge is intentionally deferred because it changes engine lifecycle semantics more deeply than the event, API, and UI work in M4a.

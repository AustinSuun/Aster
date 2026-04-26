import type { AsterEvent, ArtifactState } from "../events/types";

export type OpsServiceOptions = {
  appendEvent: (event: AsterEvent) => Promise<void>;
  now: () => string;
  ids: {
    run: () => string;
    task: () => string;
    agent: () => string;
    workspace: () => string;
    artifact: () => string;
  };
};

export type CreateRunInput = {
  goal: string;
  repoPath: string;
};

export type ProposeTaskInput = {
  runId: string;
  title: string;
  ownerPaths: string[];
  validationCommands: string[];
};

export type DispatchWorkerInput = {
  runId: string;
  taskId: string;
  workspaceRoot: string;
};

export type SubmitArtifactInput = {
  runId: string;
  taskId: string;
  agentId: string;
  artifactId: string;
  diffPath: string;
  summaryPath: string;
  verificationStatus: ArtifactState["verification_status"];
};

export class OpsService {
  constructor(private readonly options: OpsServiceOptions) {}

  async createRun(input: CreateRunInput): Promise<string> {
    const runId = this.options.ids.run();
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "run.created",
      run_id: runId,
      payload: { goal: input.goal, repo_path: input.repoPath }
    });
    return runId;
  }

  async proposeTask(input: ProposeTaskInput): Promise<string> {
    const taskId = this.options.ids.task();
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "task.proposed",
      run_id: input.runId,
      task_id: taskId,
      payload: {
        title: input.title,
        owner_paths: input.ownerPaths,
        validation_commands: input.validationCommands
      }
    });
    return taskId;
  }

  async dispatchWorker(input: DispatchWorkerInput): Promise<string> {
    const agentId = this.options.ids.agent();
    const workspaceId = this.options.ids.workspace();

    await this.options.appendEvent({
      ts: this.options.now(),
      type: "agent.spawned",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: agentId,
      payload: { role: "worker", engine: "codex", status: "running" }
    });
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "workspace.ready",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: agentId,
      workspace_id: workspaceId,
      payload: { kind: "git-worktree", root_path: input.workspaceRoot }
    });
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "task.dispatched",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: agentId,
      workspace_id: workspaceId,
      payload: {}
    });

    return agentId;
  }

  async submitArtifact(input: SubmitArtifactInput): Promise<void> {
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "artifact.submitted",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: input.agentId,
      artifact_id: input.artifactId,
      payload: {
        diff_path: input.diffPath,
        summary_path: input.summaryPath,
        verification_status: input.verificationStatus
      }
    });
  }
}

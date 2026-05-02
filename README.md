# Aster

Aster is a local Codex-first multi-agent workspace for code engineering collaboration.

## Development

Install dependencies:

```bash
pnpm install
```

Run tests:

```bash
pnpm test
```

Run the server:

```bash
pnpm dev:server
```

Run the web app:

```bash
pnpm dev:web
```

## Agent Chat And Wake

Aster models collaboration inside a single run. Messages are stored as `message.appended` events, while wake routing and management decisions are stored as `wake.*` events. Direct `@agent` collaboration messages can be auto-approved, group mentions enter the management queue, and structural or task-change intents require management review.

## Architecture

The design spec is in `docs/superpowers/specs/2026-04-24-aster-codex-first-design.md`.

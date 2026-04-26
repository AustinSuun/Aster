# Verification

Run the full verification suite before claiming a milestone is complete.

```bash
pnpm lint
pnpm test
pnpm build
```

For runtime tasks that call Codex, use injected command runners in tests. Do not require live Codex CLI calls in unit tests.

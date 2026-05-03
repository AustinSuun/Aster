# Verification

Run the full verification suite before claiming a milestone is complete.

```bash
pnpm lint
pnpm test
pnpm build
```

## Agent Chat And Wake M4a

Run these commands after changing chat, wake, API, or workspace UI behavior:

```bash
pnpm --filter @aster/server test -- events.test.ts wake-service.test.ts http.test.ts
pnpm --filter @aster/web test -- App.test.tsx
pnpm test
pnpm lint
pnpm build
```

For runtime tasks that call Codex, use injected command runners in tests. Do not require live Codex CLI calls in unit tests.

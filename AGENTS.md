# Agent instructions (TalkStage)

Read `HANDOFF.md` first: it has the architecture, security model, what is done, the backlog and the workflow.

Rules for any coding agent working in this repository:
1. Never weaken the security model (HANDOFF.md section 4): owner = custom claim, verified WebSocket identity,
   server-only coins / crown points, unique nicknames, rank-based moderation.
2. Never commit secrets (service-account keys, `.env`). Do not add the owner's email to code or rules.
3. Firestore rules and Kotlin are easy to break without a test run: say what you could not test.
4. Keep changes small and reviewable; prefer one feature per branch / patch.
5. Web checks: `npx tsc --noEmit` and `npx vite build`. App: build in Android Studio.
6. The owner reads Arabic (Egyptian). User-facing text should have Arabic translations (`src/i18n/translations.ts`).

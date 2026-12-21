---
id: expense-qa
title: Verify the demo and write its README
status: planned
runner: claude
parent_ids:
  - expense-core
  - expense-ui
track: qa
branch: feat/expense-qa
worktree: ../wt-expense-qa
---

## Spec

Final QA of the expense tracker demo in examples/expense-tracker/. Run `node --test examples/expense-tracker/` and confirm it passes. Read index.html and app.js and check that they use only the exports of expenses.js and meet the behavior described: add, view and total, with inline errors. Fix small defects you find, only inside examples/expense-tracker/. Add examples/expense-tracker/README.md of at most 15 lines: what the demo is, how to run the tests, and how to serve the page. Confirm with `git status` that nothing outside examples/expense-tracker/ changed, so AgentGraph itself is untouched.

## Checklist

- [ ] Tests pass via node --test
- [ ] The UI uses only the exports of expenses.js and handles errors
- [ ] README.md says how to run the tests and serve the page
- [ ] git status shows changes only under examples/expense-tracker/

## Handoff Summary

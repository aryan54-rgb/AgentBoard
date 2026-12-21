---
id: expense-ui
title: Expense tracker page
status: planned
runner: antigravity
parent_ids:
  - expense-core
track: ui
branch: feat/expense-ui
worktree: ../wt-expense-ui
---

## Spec

Create examples/expense-tracker/index.html and examples/expense-tracker/app.js, a single static page with no build step. It imports addExpense and totalOf from ./expenses.js (an ES module, so the page is served over HTTP, e.g. `npx serve examples/expense-tracker`). The page has a form with a description text input and an amount number input plus an Add button, a list of the expenses added so far (description and amount, 2 decimals), and a visible total that updates after each add. Show the validation error message from addExpense inline instead of crashing. Keep state in memory only (no persistence). Use minimal inline CSS that is clean and readable. Do not modify any file outside examples/expense-tracker/. Acceptance: adding two expenses shows both rows and the correct total; an invalid amount shows an error and leaves the list unchanged.

## Checklist

- [ ] Form adds an expense and the list re-renders
- [ ] The total is shown and updates after each add
- [ ] Invalid input shows an inline error and leaves the list unchanged
- [ ] Only files inside examples/expense-tracker/ are changed

## Handoff Summary

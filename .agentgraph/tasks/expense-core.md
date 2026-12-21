---
id: expense-core
title: Expense store and total logic
status: planned
runner: codex
parent_ids: []
track: backend
branch: feat/expense-core
worktree: ../wt-expense-core
---

## Spec

Create a self-contained expense tracker demo in the new directory examples/expense-tracker/ (do not modify any file outside it; do not touch AgentGraph's src/ or web/). Write examples/expense-tracker/expenses.js, a dependency-free ES module exporting: addExpense(list, {description, amount}) which returns a NEW array with the expense appended (id auto-assigned, amount must be a finite number > 0 and description a non-empty trimmed string, otherwise throw an Error); and totalOf(list) which returns the sum rounded to 2 decimals (0 for an empty list). Add examples/expense-tracker/expenses.test.js using node:test and node:assert, covering add, validation errors, empty total, and a float case (0.1 + 0.2 gives 0.3). Run with `node --test examples/expense-tracker/`. Acceptance: the tests pass; no npm dependencies.

## Checklist

- [ ] addExpense validates input and returns a new array
- [ ] totalOf rounds to 2 decimals and returns 0 for an empty list
- [ ] node:test tests cover add, invalid input, empty total and float rounding
- [ ] Nothing outside examples/expense-tracker/ is modified

## Handoff Summary

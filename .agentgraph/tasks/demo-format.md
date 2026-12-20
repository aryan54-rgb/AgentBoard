---
id: demo-format
title: Define the example catalog format
status: done
runner: claude
parent_ids: []
branch: feat/demo-format
worktree: ../wt-demo-format
---

## Spec

Choose a small text format for a sample book catalog and record the column order.

## Checklist

- [x] Choose an encoding and delimiter
- [x] Specify the header row

## Handoff Summary

Use UTF-8 CSV with the header `title,author,year`. Each row describes one book.

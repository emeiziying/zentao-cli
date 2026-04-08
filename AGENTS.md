# AGENTS.md

This repository is a CLI wrapper for Zentao RESTful API v1.

## Working Rules

- Keep changes focused. Do not revert unrelated work already present in the tree.
- Prefer updating existing command, runtime, parser, and test coverage together when changing CLI behavior.
- Verify user-facing command changes against both `README.md` and runtime help text.

## API Coverage Maintenance

`docs/restful-api-v1-coverage.md` is a living source of truth for wrapped RESTful API v1.0 coverage.

Update `docs/restful-api-v1-coverage.md` immediately when any of the following changes:

- a new first-class CLI command wraps a RESTful API v1.0 endpoint
- an existing wrapped endpoint is removed, renamed, or remapped
- resource scope rules change, such as product-scoped, project-scoped, or execution-scoped list behavior
- the public command surface in `README.md` or runtime help changes in a way that affects v1.0 coverage
- verification status changes in a way that affects the report summary

When updating the coverage doc, keep these sections in sync:

- `Summary`
- `Wrapped APIs`
- `Module Progress`
- `Full v1.0 Endpoint Inventory`
- `Evidence`
- `Last verified`

## Definition Of Wrapped

- Count only dedicated first-class CLI commands as wrapped coverage.
- Do not count `zentao request` as wrapped coverage for a specific endpoint.
- Do not count non-API commands such as `logout` and `config show`.

## Verification

Before closing work that changes CLI behavior or coverage reporting, run:

- `pnpm test`
- `pnpm exec tsc --noEmit`

If a change affects coverage and `docs/restful-api-v1-coverage.md` was not updated, treat the work as incomplete.

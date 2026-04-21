# Multi-`.retro` composition (`@import`)

Retro v0.3 introduces `@import` — a way to compose a system from multiple `.retro` files. Use it when one `.retro` would be too large or when subsystems have genuinely independent guarantees that deserve their own program.

A working demo lives at [`examples/multi-system/`](../examples/multi-system/).

## Syntax

```retro
system Main {
  @import "./auth.retro" as Auth
  @import "./billing.retro" as Billing
  @import "../shared/logging.retro" as Log

  @future { ... }
  @shape  { ... }
  @flow   {
    on HttpRequest from Client {
      verify(Auth.TokenStore, session)
        -> meter(Billing.UsageMeter, usage)
        -> respond(RequestHandler, result)
    }
  }
}
```

Three rules:

1. **Path is a string literal.** Relative paths are resolved against the file containing the `@import` (Node / Python / Rust convention), not against the root.
2. **Alias is required.** `@import "./auth.retro"` with no `as Alias` is a parse error. The alias is local to the file declaring the import.
3. **Cross-file references use the alias as a prefix.** `Auth.TokenStore` resolves to the `TokenStore` module inside `auth.retro`. `Auth.user_verifiable_offline_n_days` resolves to the guarantee of that name in `auth.retro`'s `@future`.

## What you can reference across files

After `@import "./auth.retro" as Auth`, the following are valid references in the importing file:

- `Auth.<GuaranteeName>` — any guarantee declared in `auth.retro`'s `@future` block.
- `Auth.<BehaviorName>` — any behavior declared in `auth.retro`'s `@future` block.
- `Auth.<ModuleName>` — any module declared in `auth.retro`'s `@shape` block.

References to non-existent guarantees fire `S018`. References to non-existent modules fire `S019`. Both are surfaced with the exact dotted path so the fix is obvious.

## What `@import` does NOT do

- **No re-export.** If `auth.retro` imports `crypto.retro`, the importing file does not see `crypto` through `Auth`. Each file declares its own imports.
- **No partial imports.** You import the whole file under one alias; there's no `@import { TokenStore } from "./auth.retro"`.
- **No renaming of inner names.** `Auth.TokenStore` is the only way to refer to it; you can't alias the module itself.
- **No code execution.** `@import` is a structural reference; it does not affect `retro emit` ordering or behavior beyond walking the file graph.

## Loader behavior

The loader walks the import graph depth-first from the root file:

- **Diamond imports load once.** If A imports B and C, and both import D, D is parsed exactly once. The DAG is preserved.
- **Cycles are caught.** `A imports B imports A` is rejected with `L003` and a chain showing the cycle.
- **Missing files** are reported with `L001`. Parse errors inside imported files are reported with `L002`. Duplicate aliases in the same file are `L004`.
- The CLI surfaces these as part of the validation flow — no separate command needed.

## Validation

`retro validate <file>` (the default) walks the `@import` graph and validates every module. Use `--no-imports` to validate a single file in isolation:

```bash
retro validate main.retro                  # walks @import graph
retro validate --no-imports auth.retro     # auth alone, useful as a sub-file sanity check
```

Cross-file rules:

| Code | What it catches |
|------|-----------------|
| `S018` | Cross-file reference to a guarantee/behavior name that doesn't exist in the imported file's `@future`. |
| `S019` | Cross-file reference to a module name that doesn't exist in the imported file's `@shape`. |
| `L001`–`L005` | Loader-side errors: missing file, parse error, cycle, duplicate alias, invalid alias shape. |

The existing single-file rules (`S002`–`S015`, `E001`) run on every loaded module, with results tagged by file so output is groupable.

## Status output

`retro status main.retro` lists declared imports under a dedicated section:

```
system AppMain

  ✓ @header  (4 fields)
     summary: Top-level app composing Auth + Billing
  ✓ @future  (1 guarantee, 0 behaviors)
  ✓ @shape   (1 module, 0 version choices)
  ✓ @flow    (1 transition)
  ✗ @impl    empty

  imports
     → Auth = ./auth.retro
     → Billing = ./billing.retro

  validity: structural PASS
```

## Emit behavior

`retro emit <file> --out ./out` walks the import graph and emits `@impl` files from every loaded module. Each system contributes its own `@impl` files relative to `--out`. Use `--no-imports` to emit only the named file.

## When to use `@import` vs multi-file `@impl`

These are different features that solve different problems:

- **Multi-file `@impl`** (`@impl(target: lang) { file "src/a.py" { ... } file "src/b.py" { ... } }`) — one system, many output files. Use when the implementation is naturally several files but the design is one cohesive system.
- **`@import`** (this doc) — many systems, each with their own `@future` / `@shape` / `@flow`, composed at the top. Use when subsystems have genuinely independent guarantees worth their own programs.

A typical product is *both*: a top-level `main.retro` imports several subsystem `.retro` files, each of which has multi-file `@impl` blocks emitting many source files.

## Versioning note

`@import` is a v0.3 feature. v0.2 programs (single `.retro` files) parse and validate identically — the absence of `@import` declarations is the default, no migration needed.

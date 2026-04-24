# Retro grammar — quick reference

Small cheat sheet for the parts of Retro syntax that aren't self-explanatory from reading an example. Reach for this when the parser rejects something that "should work."

## `@flow` transitions and arrows

A transition is a labeled chain of steps:

```retro
on EventName from Source {
  step1(args)
    -> step2(args)
    -> step3(args)
}
```

Between two steps you may insert a **typed arrow annotation**:

```retro
on CargoContract from Broker {
  plan(RouteSolver, contract)
    -> RoutePlan                     // typed arrow — asserts the output type
    -> audit(ThreatModel, plan)
    -> VerifiedRoute                 // typed arrow — can also terminate a chain
    -> assign(Dispatcher, route)
}
```

### The rule after `->`

After a `->`, the parser expects **one of exactly two things**:

| Token                              | Meaning                                      |
| ---------------------------------- | -------------------------------------------- |
| `PascalCaseName` (no parens)       | Typed arrow — asserts the current output type |
| `snake_or_camel_name(args)`        | Next chain step (function call)               |

That's it. The parser distinguishes these by:
1. **Casing of the first character** — uppercase → type annotation; lowercase → function call.
2. **Presence of `(`** — parens → function call; no parens → type annotation.

**Error case.** A lowercase identifier with no parens (`-> second`) is neither — it's not a valid type (wrong case) and not a valid call (no args). The parser now rejects this with:

```
After '->', expected either a type name (PascalCase, e.g. 'RoutePlan')
or a function call like 'second(args)'. Got bare identifier 'second' without parens.
```

Fix: either capitalize to make it a type (`-> Second`) or add parens to make it a call (`-> second(args)`).

## Property values inside blocks

Inside any block (`@future` guarantees, `@shape` modules, `@header`, extensions…) a property takes one of three value forms:

```retro
description: "strings in double quotes"              // string
tags: [productivity, crdt, realtime]                 // array (identifiers or strings)
constraint: latency < 200ms                          // raw — any token sequence until newline/brace/@
```

Raw values stop at a newline, a `}`, or an `@delta`/`@history`/`@version` annotation — so you can't split a raw value across multiple lines without quoting it.

**Repeated keys are preserved.** If the same key appears on multiple sibling lines — common with `constraint:` in `@future` guarantees — every value is kept. The AST exposes two views per block:

- `properties[key]` — last-wins single value (backward compat; what validator/viz/status read).
- `propertiesList[key]` — ordered array of every value for that key (length-1 for single-occurrence keys; full list for repeated ones).

```retro
guarantee duration {
  constraint: min_seconds = 118
  constraint: max_seconds = 130
}
```

`retro ast --json` merges repeated `constraint:` lines into one `constraints: { min_seconds, max_seconds }` object. Inner-field collisions (two `constraint: min_seconds = X` lines) resolve last-wins silently.

## `@version` blocks

Module alternatives use `@version(name, status)`:

```retro
module Sync {
  @version("websocket", active) {
    protocol: ws
  }
  @version("sse", dormant, reason: "too slow") {
    protocol: sse
  }
}
```

- Exactly one version must be `active` (enforced by `S004`).
- `dormant` versions must include a `reason:` (enforced by `S005`).

Same grammar works inside `@impl` to pick between language-specific implementations.

## `@impl` — raw code vs `file` blocks vs `@version`

An `@impl(target: lang)` block can hold **one** of three shapes:

```retro
// 1. Raw code — single anonymous file
@impl(target: python) {
  def main(): ...
}

// 2. Multiple files — each one a `file "path" { code }` block
@impl(target: typescript) {
  file "src/index.ts" { ... }
  file "src/utils.ts" { ... }
}

// 3. Language-alternative versions
@impl(target: rust) {
  @version("tokio", active) { ... }
  @version("async-std", dormant, reason: "smaller community") { ... }
}
```

Mixing these within a single `@impl` isn't supported — pick one shape per target.

## `@header` — flat only

```retro
@header {
  summary: "one-paragraph agent intropoint"     // required when @header is present
  owner: "jordan"
  status: "active"
  since: "2026-04-19"
  tags: [music, generative]
  entrypoint: "src/main.py"
}
```

No nested objects inside `@header` — keep it flat. Unknown fields are tolerated.

## `@import` declarations (v0.3)

```retro
system Main {
  @import "./auth.retro" as Auth
  @import "../shared/logging.retro" as Log
  ...
}
```

- Path is a string literal, resolved relative to the importing file.
- `as Alias` is required.
- Cross-file references take the form `Alias.Name` — resolves to a guarantee, behavior, or module in the imported file.
- Cycle detection (`L003`), missing files (`L001`), parse errors in imports (`L002`), duplicate aliases (`L004`) are all reported by the loader.

Full reference: [`docs/imports.md`](imports.md).

## `@extension` declarations

At the top of the system block:

```retro
@extension "vendor.name" version "0.1" {
  description: "what this extension is"
  schema: {
    some_block: required
    other_block: optional
  }
}
```

`name` and `version` must be non-empty strings (enforced by `S015`). `schema:` is a human-readable spec today; Tier-2 enforcement is a follow-up.

## Unknown `@blocks` (Tier-1 extensions)

Any `@identifier { ... }` that isn't one of the five core blocks (`header`, `future`, `shape`, `flow`, `impl`) or `@extension` is parsed as an extension block. Its body is preserved verbatim — nested braces, strings, comments all allowed. The validator emits an `INFO [E001]` per detected block and never errors.

## Comments

- Line comments: `//` (anywhere outside a string)
- Python-style `#` comments are also accepted inside `@impl` raw code blocks.

Comments never affect parsing.

## `@retro:` back-reference comments (convention)

When you write an `@impl file "path" { ... }` block that contains real code, the body is emitted verbatim to disk by `retro emit`. That means any comment you write **inside** the file block ends up in the emitted source file — including a short back-reference that points the reader back at the `.retro` spec.

The convention:

```retro
@impl(target: python) {
  file "src/auth/session.py" {
    # @retro: Auth.TokenStore · serves user_verifiable_offline_n_days
    def verify_session(token):
        ...
  }
}
```

After `retro emit`, `src/auth/session.py` literally contains that comment. An agent (or human) reading the code cold can grep `@retro:` to navigate back to the spec; a refactor agent can list every file related to a guarantee with one `grep`.

**Format** (loose, not enforced): `<comment-prefix> @retro: <EntityPath>[ · <descriptor>]`
- `<comment-prefix>` is whatever the target language uses — `#` for Python/shell, `//` for TS/JS/C-family, `<!--` / `-->` for HTML, etc.
- `<EntityPath>` references the `.retro`: module name, guarantee name, or `Alias.Name` for imported entities.
- `<descriptor>` is free-form human prose — usually `serves <guaranteeName>` or a short phrase.

**Use sparingly — noise matters.** The pattern that reads well:
- **Yes:** one comment at file-top naming the module the file implements.
- **Yes:** one comment above a major class or entrypoint function if the file has more than one.
- **No:** one above every function. That becomes visual noise and loses the signal.
- **No:** when the reader clearly already has the `.retro` in context (e.g. you're handing them both in the same message).

**It's a convention, not a keyword.** No parser support, no validator enforcement today — Retro simply preserves whatever you write inside `@impl` file bodies. A future `retro check-emit` command could scan emitted files for `@retro:` markers and verify each still resolves against the `.retro`; defer that until drift-catching becomes a felt need.

**The point of the convention:** when a reader (usually an agent) opens emitted code without the `.retro` open, the comment tells them *why* the code exists and *where* the semantic source lives. The `.retro` stays the source of truth; the comment is just a breadcrumb back.

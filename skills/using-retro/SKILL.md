---
name: using-retro
description: Use when the user opens, edits, or asks about a `.retro` file, mentions Retro / retrograde development / spec-first design, or wants to scaffold a system from guarantees backwards to code. Teaches how to drive the `retro` CLI, read the five-block structure, work with extensions, and use the validator's structural + semantic feedback loop.
---

# Using Retro

Retro is a **retrograde programming language** — software developed backwards from the future state. A `.retro` file co-locates intent (`@future`), architecture (`@shape`), logic (`@flow`), and code (`@impl`) in one program with a hybrid validator that catches drift between every level.

If this skill activated, you're working on or near a Retro program. Do the steps below in order.

## 1. First-run setup (once per machine)

Check the CLI is reachable: `retro --help`. If not:

1. The CLI is **not on PATH** by convention. Either install the Claude Code plugin (`/plugin marketplace add tensorpunk-labs/retro` then `/plugin install retro@tensorpunk-labs-retro`), or alias the CLI:
   ```bash
   alias retro="node <path-to-retro-repo>/packages/cli/dist/index.js"
   ```
2. If the user hasn't built it yet: `pnpm install && pnpm build` from the repo root.
3. Confirm with `retro --help` — you should see 8 commands: `init`, `validate`, `status`, `emit`, `delta`, `versions`, `viz`.

If the CLI is reachable, skip this section.

## 2. Read the file before touching it

When opening a `.retro` file, **don't dive into `@impl` first**. Read top-down:

1. `@header.summary` (if present) — one-paragraph entrypoint to what the system is for
2. `@future` — guarantees and constraints. These bound everything below.
3. `@shape` — modules, technology choices via `@version`, and `serves: [guarantee]` mappings
4. `@flow` — inter-module choreography with typed arrows (`-> TypeName ->`)
5. `@impl` — the real code, possibly across multiple `file "path" { ... }` blocks

Run `retro status <file>` for a quick level-completion overview before reading.

## 3. Validate before and after edits

Always: `retro validate --structural-only <file>` after any non-trivial edit.

- **0 errors, 0 warnings** = clean.
- **`INFO [E001]`** entries are extension-block detections — not errors.
- **`WARN [S007]`** = a guarantee in `@future` has no module declaring `serves: [it]`. Usually fix by adding the `serves:` array to the right module.
- **`ERROR [S014]`** = `@header` is present but missing required `summary:`. Add or remove.
- **`ERROR [S004]`** = a module has zero or multiple active `@version` blocks. Exactly one must be `active`.
- **`ERROR [S015]`** = an `@extension` declaration is missing name or version.

Full structural rule reference + arrow grammar are in `docs/grammar-quick-ref.md`.

## 4. Authoring backwards (the actual workflow)

When asked to design a new system in Retro:

1. `retro init "your idea in plain English"` — scaffolds a skeleton.
2. **Fill `@future` first.** Guarantees are observable, constraints are measurable. Behaviors are scoped. Don't write a guarantee like "the system is fast" — write `constraint: latency < 200ms`. The upper levels naturally avoid identity claims (the E-Prime property — see whitepaper).
3. **Then `@shape`.** Each module declares `serves: [guarantee_name]` to map back to `@future`. Use `@version` blocks to capture rejected technology alternatives with `reason:` — they resurface when constraints change.
4. **Then `@flow`.** Transitions: `on EventName from Source { step(args) -> TypeName -> step(args) }`. Typed arrows assert what data crosses module boundaries; the validator checks against `emits`/`accepts`.
5. **Finally `@impl`.** Single-file (`@impl(target: lang) { code }`), multi-file (`file "path" { code }` blocks for parallel-subagent implementation), or per-language `@version` for multi-target.
6. Run `retro validate <file>` between each level. Semantic prompts (LLM-driven) catch drift the structural rules can't.

## 5. The `@flow` arrow rule (most common parse error)

After `->` the parser expects **exactly one of**:
- A **PascalCase type name** (no parens) — typed arrow annotation
- A **lowercase function call** with parens — `name(args)`

`-> name` (lowercase, no parens) is rejected with an explanatory error. Either capitalize (`-> Name`) or add parens (`-> name(args)`).

## 6. Visual companion (experimental)

`retro viz <file>` launches a live dashboard at `localhost:5555` with the crystal shape (one ring per filled level), architecture graph, and live validation feedback. Useful while authoring; run it in the background. **Marked experimental** — works for the four core blocks but doesn't yet render `@header`, `@extension` declarations, or unknown extension blocks. A dedicated polish session is deferred to v0.3+. Don't pitch it as a finished product to users — frame it as a preview.

## 7. Multi-file `@impl` and the DAG boundary

For non-trivial implementations, use multi-file form:

```retro
@impl(target: typescript) {
  file "src/parser.ts" { ... }
  file "src/validator.ts" { ... }
}
```

This is the natural boundary between **single-agent design** (`@future` → `@shape` → `@flow`) and **parallel-DAG implementation** (each `file` block is an independent compilation unit a subagent can write). After parallel implementation, a single agent runs `retro validate` to catch drift between independently-written file blocks.

## 8. Multi-`.retro` composition (`@import`, v0.3)

When a system is too large for one file or has subsystems with genuinely independent guarantees, split across `.retro` files and compose with `@import`:

```retro
system Main {
  @import "./auth.retro" as Auth
  @import "./billing.retro" as Billing
  @flow {
    on Request from Client {
      verify(Auth.TokenStore, session)
        -> meter(Billing.UsageMeter, usage)
    }
  }
}
```

- Path is a string literal, resolved relative to the importing file (Node/Python convention).
- `as Alias` is **required**.
- Cross-file references use `Alias.Name` — resolves to guarantees, behaviors, or modules in the imported file.
- `retro validate <root>` walks the entire import graph by default. Use `--no-imports` to validate one file in isolation.
- New error codes: `S018` (cross-file guarantee not found), `S019` (cross-file module not found), `L001`-`L005` (loader: missing file, parse error in import, cycle, duplicate alias, invalid alias).

Use `@import` when subsystems have independent guarantees. Use multi-file `@impl` (one system, many `file "path" { ... }` blocks) when the design is one cohesive system but the implementation needs many files. They compose: a typical product is `main.retro` imports several subsystem `.retro` files, each with multi-file `@impl`.

Full reference: `docs/imports.md`. Demo: `examples/multi-system/`.

## 9. Reading emitted code — `@retro:` back-references

When you open a source file that was emitted from a `.retro` (or written under the Retro convention), look for a comment at the top of the file or above a major symbol:

```python
# @retro: Auth.TokenStore · serves user_verifiable_offline_n_days
def verify_session(token): ...
```

That's a **back-reference** — it names which module/guarantee in the `.retro` this code implements. If you see one:

1. **Respect it.** The `.retro` is the source of truth. Behavioral changes to this code likely have a spec consequence — note which guarantee is named and think twice before diverging from it.
2. **Use it for navigation.** `grep -r "@retro: Auth\."` across the repo lists every file related to the `Auth` imported subsystem. Fastest way to find all the code under one guarantee.
3. **Use it for deposits.** When describing what you changed in a handoff, cite the `.retro` entity from the comment (`"modified TokenStore which serves user_verifiable_offline_n_days"`) — matches the spec vocabulary and reads clean.

**When writing new code to a Retro project:** if you're adding an `@impl file "path" { ... }` block for a module with real logic, add a single `@retro:` comment at file-top. Format: `@retro: <EntityPath>[ · <descriptor>]`. Use the comment prefix the target language uses (`#`, `//`, `<!--` / `-->`, etc.).

**Don't over-annotate.** One line at file-top — or above a major class if the file has several. NOT above every function. Signal, not noise.

**It's a convention, not a keyword.** No parser enforcement; the comment is preserved because Retro emits `@impl` file bodies verbatim. That's the whole mechanism.

## 10. Extensions — when the user wants domain vocabulary

If the user wants blocks like `@fleet`, `@primordial`, `@timing`, etc. that aren't core:

- **Tier 1 (works today):** any `@identifier { ... }` parses as a passthrough block. No declaration needed; validator emits `INFO [E001]`.
- **Tier 2 (declare formally):** add `@extension "vendor.name" version "0.1" { schema: { block: required } }` at the top of the system block. Schema enforcement is deferred but the declaration is parsed and listed.
- **Tier 3 (`@macro`):** designed only, not implemented.

Canonical demo: `examples/stellar-supply-chain.retro` (logistics.stellar with `@fleet`, `@jumproute`, `@faction`, `@contract`). Full guide: `docs/extensions.md` and `docs/extensions-handback.md`.

## 11. CLI surface

| Command | Purpose |
|---------|---------|
| `retro init "<idea>"` | Scaffold a `.retro` file |
| `retro status <file>` | Level-completion overview + extensions list |
| `retro validate <file>` | Structural + semantic check |
| `retro validate --structural-only <file>` | Structural only (no LLM) |
| `retro emit <file> --out <dir>` | Extract `@impl` into real project files |
| `retro viz <file>` | Live visual companion at `localhost:5555` *(experimental)* |
| `retro delta <file>` | Show change history (`@delta` annotations) |
| `retro versions <file>` | Show dormant `@version` alternatives with reasons |

## 12. The one-line principle

Retro's value is the **constraint propagation between levels**, not any single level in isolation. A `@future` without a `@shape` is just a wishlist. An `@impl` without a `@future` is just code. The validator catching drift is the whole product.

---

*Retro is Apache 2.0 (core). Domain: https://retrolang.dev. Repo: https://github.com/Tensorpunk-Labs/retro. Full grammar reference: `docs/grammar-quick-ref.md`. Extensions: `docs/extensions.md`. Whitepaper: `docs/retro-whitepaper.md`.*

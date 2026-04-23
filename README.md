# Retro

**A language for agents.**

A retrograde programming language — software is built backwards from the future state. Designed for AI agents to write, validate, and iterate on, without drifting from the spec.

[retrolang.dev](https://retrolang.dev) · Apache 2.0

A `.retro` file co-locates intent (`@future`), architecture (`@shape`), logic (`@flow`), and code (`@impl`) in one program with a hybrid validator that catches drift between every level. The agent declares the future state first, then refines backwards toward code; the validator enforces that every layer satisfies the layers above it.

## A/B-tested

| Approach | Score | Notes |
|---|---|---|
| Forward-progressive | 62/72 (86.1%) | Misinterpreted overlap invariant — let invalid bookings through (dangerous failure mode) |
| **Retro workflow** | **66/72 (91.7%)** | Got overlap detection right because the `@future` guarantee was co-located with implementation. Failures rejected valid requests (safe failure mode) |

Same spec, same model, same 72-test suite written before either implementation. Different failure modes, not just different scores.

## What is Retro?

Traditional development moves forward: start from boilerplate, build up through layers of abstraction, hope the result still matches the original intent. Along the way intent gets lost — requirements live in a ticket tracker, the architecture in a doc, the implementation in code, and the links between them in someone's head.

When requirements change, you manually trace through everything to find what broke. When agents write code, nothing catches when they drift from the spec.

A Retro program has four core abstraction levels (plus an optional `@header` for agent-facing metadata), each a strict refinement of the one above:

| Level | Block | What it captures |
|-------|-------|------------------|
| meta | `@header` | Optional one-paragraph agent intropoint + tags + entrypoint |
| 0 | `@future` | Guarantees, constraints, observable behaviors |
| 1 | `@shape` | Modules, interfaces, data structures, technology choices via `@version` |
| 2 | `@flow` | Inter-module choreography with typed arrows (`-> TypeName ->`) |
| 3 | `@impl` | Real code in any target language (single-file, multi-file, or per-language `@version`) |

The program is **valid at every stage**. A file with only `@future` is a complete program. Each level you add makes it more concrete, but never less coherent.

## Install with Claude Code

If you have Claude Code, the `/retro` plugin is the fastest path:

```
/plugin marketplace add Tensorpunk-Labs/retro
/plugin install retro@tensorpunk-labs-retro
/retro
```

The `/retro` command walks you through scaffolding a system from guarantees backwards. The bundled `using-retro` skill auto-loads when you open a `.retro` file so any agent picks up the right authoring patterns without you having to remember them.

## Manual install (CLI)

### Prerequisites

- Node.js 20+
- pnpm

### Build

```bash
git clone https://github.com/Tensorpunk-Labs/retro
cd retro
pnpm install
pnpm build
```

The CLI is not on PATH by convention. Either alias it:

```bash
alias retro="node $(pwd)/packages/cli/dist/index.js"
```

Or invoke directly: `node packages/cli/dist/index.js --help`.

### First program

```bash
retro init "your idea in plain English"   # Scaffolds a .retro skeleton
retro status your-program.retro           # Level-completion overview
retro validate your-program.retro         # Structural + semantic check
retro viz your-program.retro              # Live visual companion at localhost:5555
retro emit your-program.retro --out ./src # Extract @impl to real files
```

## Hybrid validator

Two layers:

1. **Structural (deterministic, 15 rules)** — reference integrity (`S002`), version completeness (`S004`/`S005`), level contiguity (`S010`), guarantee mapping via `serves:` (`S007`/`S011`), typed arrow contracts (`S012`), file uniqueness (`S013`), `@header` summary (`S014`), `@extension` validity (`S015`). Instant, no LLM needed.
2. **Semantic (LLM-powered)** — adversarial prompts that ask the model to find violations, not confirm correctness. Pairs upper levels against lower levels.

Together they create a self-correcting loop: the agent writes, the validator catches drift, the agent fixes, repeat.

## Extensibility

Retro core stays domain-neutral. Domain-specific vocabularies live as extensions:

- **Tier 1** — open `@block` passthrough. Any `@identifier { ... }` parses without erroring; validator emits `INFO` per detected block.
- **Tier 2** — `@extension "vendor.name" version "0.1" { schema: { block: required } }` declares the extension formally.
- **Tier 3** — inline `@macro` expansions, designed only.

The canonical demo is `examples/stellar-supply-chain.retro` — a logistics vocabulary with `@fleet`, `@jumproute`, `@faction`, `@contract`. Full guide: [`docs/extensions.md`](docs/extensions.md).

## Emitted code back-references (convention)

When an `@impl file "path" { ... }` block contains real code, add a short `@retro:` comment at the top of the file body:

```retro
@impl(target: python) {
  file "src/auth/session.py" {
    # @retro: Auth.TokenStore · serves user_verifiable_offline_n_days
    def verify_session(token):
        ...
  }
}
```

The comment is preserved verbatim by `retro emit`, so an agent reading the emitted source can `grep @retro:` to navigate back to the `.retro` spec without hunting. The `.retro` stays the source of truth; the comment is just a breadcrumb.

**Use sparingly** — file-top or above a major class only, NOT every function. See [`docs/grammar-quick-ref.md`](docs/grammar-quick-ref.md) for the full convention.

## Examples

- [`whiteboard.retro`](examples/whiteboard.retro) — collaborative whiteboard with CRDT sync (canonical)
- [`todo.retro`](examples/todo.retro) — simple todo with persistence
- [`habit-tracker.retro`](examples/habit-tracker.retro)
- [`commit-linter.retro`](examples/commit-linter.retro)
- [`expense-tracker.retro`](examples/expense-tracker.retro)
- [`express-api.retro`](examples/express-api.retro)
- [`stellar-supply-chain.retro`](examples/stellar-supply-chain.retro) — extensibility demo

## CLI reference

| Command | Purpose |
|---------|---------|
| `retro init "<idea>"` | Scaffold a `.retro` file |
| `retro status <file>` | Level-completion overview + extensions list |
| `retro validate <file>` | Structural + semantic check |
| `retro validate --structural-only <file>` | Structural only (no LLM) |
| `retro emit <file> --out <dir>` | Extract `@impl` into real project files |
| `retro viz <file>` | Live visual companion at `localhost:5555` *(experimental)* |
| `retro delta <file>` | Show change history (`@delta` annotations) |
| `retro versions <file>` | Show dormant `@version` alternatives |

## Documentation

- [Extensions](docs/extensions.md) — three-tier model with worked example
- [Grammar Quick Reference](docs/grammar-quick-ref.md) — syntax cheat sheet
- [Whitepaper](docs/retro-whitepaper.md) — paradigm overview
- [Contributing](CONTRIBUTING.md)
- Live agent-facing protocol: [retrolang.dev/llms.txt](https://retrolang.dev/llms.txt)

## License

Retro core (parser, validator, CLI, `/retro` skill, language specification) is licensed under **Apache License 2.0** — free for any use including commercial. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Future commercial tooling built around Retro by Tensorpunk Labs (e.g. hosted visual companion, enterprise dashboards) may ship under Business Source License 1.1 in clearly-marked separate packages.

## Built by

[Tensorpunk Labs](https://tensorpunklabs.com) — agent-native developer tools. Sister product: [Relay](https://relaymemory.com), context flow protocol for AI teams.

Contact: contact@tensorpunk.com

# Retro extensions — author handback

This is the concrete guide for anyone shipping a Retro extension today. It covers exactly what Tier-1 gives you, what Tier-2 lets you declare (even while enforcement is stubbed), and how to verify your `.retro` files parse.

The worked example throughout is `logistics.stellar`, the stellar-supply-chain demo shipped with Retro in `examples/stellar-supply-chain.retro`. Any other domain extension follows the same shape.

## What ships today

### Parser
- New optional core block: `@header { summary: "...", ... }`. Flat key/value + array properties, no nested structure. `summary` is required when the block is present.
- New top-level declaration: `@extension "name" version "x.y" { schema: { ... } ...props }`. Parsed and recorded; full schema enforcement is deferred.
- **Tier-1 passthrough:** any `@identifier { ... }` that isn't one of the five core blocks (`header`, `future`, `shape`, `flow`, `impl`) or `@extension` becomes an `UnknownBlock`. The body is captured verbatim — nested braces are fine.
- AST changes on `SystemDeclaration`: `header`, `extensions[]`, `unknown[]`.

### Validator
- `S014` — `@header` requires a non-empty `summary` string (error).
- `S015` — `@extension` requires non-empty `name` and `version` strings (error).
- `E001` — each detected unknown `@block` surfaces as a single `info` entry. No errors, no warnings.
- Semantic prompts now prepend `@header` summary to upstream context so the adversarial reviewer knows what the system is for.

### CLI
- `retro status` now prints `@header` summary, lists declared `@extension`s with their versions, and lists detected unknown blocks.
- `retro validate --structural-only` shows the new `INFO [E001]` entries in cyan; they do not fail exit.

### Tests
Parser: 28 tests (8 new). Validator: 22 structural tests (6 new). Total Retro-package tests: 75, all green.

## Tier-1 — use this today

You can ship `.retro` files with any extension blocks you want, right now, with zero changes on Retro's side required. Example minimal-viable file:

```retro
system StellarSupplyChain {
  @header {
    summary: "Interstellar cargo routing with faction trust modeling"
    owner: "logistics-team"
    status: "draft"
    tags: [logistics, scifi]
  }

  @future {
    guarantee delivery {
      description: "cargo arrives before contract expiry"
      constraint: on_time_rate > 0.95
    }
    guarantee fuel_margin {
      description: "every jump has reserve fuel"
      constraint: reserve_fraction >= 0.15
    }
  }

  @shape {
    module RouteSolver {
      serves: [delivery, fuel_margin]
      accepts: [CargoContract]
      emits: [RoutePlan]
    }
    module Dispatcher {
      serves: [delivery]
      accepts: [RoutePlan]
      emits: [FleetAssignment]
    }
  }

  @flow {
    on CargoContract from Broker {
      plan(RouteSolver, contract)
        -> RoutePlan
        -> assign(Dispatcher, plan)
        -> FleetAssignment
    }
  }

  @fleet {
    ship_class: heavy_freighter
    base_port: "Sol-Gateway-3"
    capacity_tons: 12000
  }

  @jumproute {
    origin: "Sol-Gateway-3"
    destination: "Proxima-Terminal-1"
    hazard_class: yellow
  }

  @faction {
    name: "Cetus Commerce Guild"
    stance: neutral
    tariff_rate: 0.08
  }

  @impl(target: python) {
    file "src/router.py" {
      def plan(contract):
          return {"waypoints": [], "fuel_plan": None}
    }
  }
}
```

Run `retro validate --structural-only path/to/file.retro`. Expected output:

```
STRUCTURAL CHECK: 0 errors, 0 warnings, 3 info

INFO  [E001] @fleet:fleet
  Detected extension block @fleet (Tier-1 passthrough)
  line N
INFO  [E001] @jumproute:jumproute
  ...
INFO  [E001] @faction:faction
  ...
```

The three extension blocks do **not** cause the file to fail validation.

## Tier-2 — add `@extension` declarations now, enforcement later

You can (and should) declare your extensions at the top of the system block:

```retro
system StellarSupplyChain {
  @header { summary: "..." }

  @extension "logistics.stellar" version "0.1" {
    description: "Domain vocabulary for interstellar cargo routing"
    schema: {
      fleet: required
      jumproute: required
      faction: optional
      contract: optional
    }
  }

  @future { ... }
}
```

**What's enforced today:**
- `name` must be a non-empty string literal
- `version` must be a non-empty string literal
- The declaration is parsed, stored on `system.extensions[]`, and listed by `retro status`.

**What's NOT enforced yet (deferred):**
- Presence of blocks marked `required` in `schema:` is not checked
- Shape of block properties (types, cardinality) is not validated
- Cross-extension naming collisions are not detected

**Recommendation:** ship `@extension` declarations now. When Tier-2 enforcement lands, your files will upgrade cleanly — no rewrite. Use the `schema:` block to document the contract even though it isn't executed yet; treat it as a human-facing spec.

**Suggested schema grammar** (informal, will be formalized in Tier-2):
- Keys are block names (e.g. `fleet`, `jumproute`)
- Values are one of: `required`, `optional`, or a nested object describing the expected properties

## Known limitations & edge cases

1. **Unknown block bodies are stored as raw strings only.** The parser does not structure-parse their contents — nested braces are preserved but not decomposed. If you need typed access to properties inside an extension block, your downstream tooling has to parse `block.body` itself until Tier-2 schema enforcement lands.
2. **Key/value access on `@header` is typed.** The header parser uses the same property/annotation path as `@future`, so `header.properties['summary']` works, but nested objects inside `@header` are not supported. Keep `@header` flat.
3. **No macro support.** Tier-3 `@macro` expansions are design-only. If you want parameterized block generation, do it server-side before writing the `.retro` file.
4. **Reserved names.** You cannot name your extension block `header`, `future`, `shape`, `flow`, `impl`, or `extension`. Those are core.
5. **`retro emit` ignores extension blocks.** It only extracts `@impl` file blocks. Extension metadata is for validation/documentation/tooling, not code generation.
6. **`retro viz` doesn't render extensions yet.** It shows the four core blocks only. This is a follow-up.

## How to verify parsing works

From your project checkout:

```bash
# Set the Retro CLI path (it's not on PATH):
RETRO="node /path/to/retro"

# Parse + structural validate:
$RETRO validate --structural-only path/to/your-file.retro

# See header summary, declared extensions, and unknown blocks:
$RETRO status path/to/your-file.retro
```

If either command shows `STRUCTURAL CHECK: 0 errors` and lists your extension blocks as `INFO [E001]` entries, your file is compliant with Tier-1 + Tier-2 today.

## What to expect from a future Retro session

Tier-2 real enforcement is the natural next step:
1. `schema:` DSL parser that turns `{ fleet: required, jumproute: optional }` into a validator check
2. New rule `S016` — required blocks declared in any `@extension.schema` must be present
3. Optional rule `S017` — detected unknown blocks without any declared `@extension` trigger a warning (Tier-1 stays pass-through as default, opt-in strictness)

Your current files will upgrade cleanly through that change.

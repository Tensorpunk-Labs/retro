# Retro Extensions

Retro core defines four abstraction levels: `@future`, `@shape`, `@flow`, `@impl`, plus an optional `@header` for universal project metadata. That's the whole domain-neutral surface — every system, in every domain, fits in those five blocks.

Some domains want more vocabulary. A stellar-logistics platform wants to talk about `@fleet`, `@jumproute`, `@faction`, and `@contract`. A hardware spec wants `@timing` and `@power`. A legal contract wants `@parties` and `@obligations`.

> For syntax details not covered here (property value forms, `@flow` arrow rules, `@version` semantics), see the [grammar quick reference](grammar-quick-ref.md).

Those vocabularies don't belong in Retro core. They belong in **extensions**.

## The three-tier extensibility model

### Tier 1 — Open `@block` passthrough _(shipped)_

Any `@identifier { ... }` block that isn't one of the five core blocks parses as an `UnknownBlock` and is preserved verbatim. The validator doesn't error; it surfaces a single `INFO` per block so tools can list what's been declared.

```retro
system StellarSupplyChain {
  @future {
    guarantee delivery { description: "cargo arrives on time" }
  }

  @fleet {
    ship_class: heavy_freighter
    base_port: "Sol-Gateway-3"
  }

  @jumproute {
    origin: "Sol-Gateway-3"
    destination: "Proxima-Terminal-1"
  }
}
```

**What you get for free:**
- `retro validate` passes
- `retro status` lists detected blocks
- Extension content is preserved exactly as written (accessible via `program.system.unknown`)

**What you don't get yet:**
- Schema enforcement
- Cross-referencing between extension blocks and core blocks
- IDE autocomplete

Tier 1 is the floor. Every valid extension has to at least pass through the parser cleanly.

### Tier 2 — `@extension` declaration + schema _(stubbed)_

A `.retro` file can declare the extensions it uses at the top of the system block:

```retro
system StellarSupplyChain {
  @header {
    summary: "Interstellar cargo routing with faction trust modeling"
  }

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

  @fleet { ... }      // declared as part of logistics.stellar v0.1
  @jumproute { ... }
}
```

**Currently enforced:**
- `@extension` name and version must be non-empty strings (`S015`)
- Declarations are parsed, validated structurally, and listed by `retro status`

**Deferred (real Tier-2 enforcement):**
- Checking that blocks named in `schema:` as `required` are actually present
- Schema shape validation for block properties
- Cross-extension collision detection (two extensions declaring `@fleet` with different schemas)

The declaration format is stable. Ship `.retro` files with `@extension` blocks today — they'll upgrade to real enforcement when Tier-2 lands without any rewrite.

### Tier 3 — Inline `@macro` _(designed, not implemented)_

A future `@macro` block would let users define parameterized expansions inside a `.retro` file:

```retro
@macro freighter_lane(origin, destination) {
  @jumproute {
    origin: origin
    destination: destination
    hazard_class: yellow
  }
}

freighter_lane("Sol-Gateway-3", "Proxima-Terminal-1")
freighter_lane("Proxima-Terminal-1", "Cetus-Outpost-4")
```

The parser would expand macros before structural validation. Design only for now; no parser or validator support.

## Worked example: `logistics.stellar`

See [`examples/stellar-supply-chain.retro`](../examples/stellar-supply-chain.retro) for the full file. Key bits:

```retro
@header {
  summary: "Interstellar cargo routing across contested jump-lanes with faction trust modeling"
  tags: [logistics, scifi]
}

@extension "logistics.stellar" version "0.1" {
  description: "Domain vocabulary for interstellar cargo routing"
  schema: {
    fleet: required
    jumproute: required
    faction: optional
    contract: optional
  }
}

@future {
  guarantee delivery { constraint: on_time_rate > 0.95 }
  guarantee faction_safety { ... }
  guarantee fuel_margin { constraint: reserve_fraction >= 0.15 }
}

@shape {
  module RouteSolver { serves: [delivery, fuel_margin] ... }
  module ThreatModel { serves: [faction_safety] ... }
  module Dispatcher { serves: [delivery] ... }
}

@fleet { ship_class: heavy_freighter, base_port: "Sol-Gateway-3", ... }
@jumproute { origin: "Sol-Gateway-3", destination: "Proxima-Terminal-1", ... }
@faction { name: "Cetus Commerce Guild", stance: neutral, ... }
@contract { id: "C-2297-441", cargo: "medical_fabricators", deadline_days: 11 }
```

`retro validate` on this file returns `0 errors, 0 warnings, 4 info` — the core validator does its job on `@future`/`@shape`/`@flow`/`@impl` as usual, and the four extension blocks surface as information without blocking.

## Design principle — why extensions aren't core

Every time a domain pressures you to add a core block, the right answer is usually "that's an extension." Retro core stays small because extensions absorb the domain shape. That matches how HTML stayed small while `<meta>` / JSON-LD / microdata / Open Graph layered on top of it.

Extensions are first-class, not second-class. A `logistics.stellar` file isn't "Retro with extra stuff bolted on" — it's a valid Retro program that happens to use the stellar-logistics vocabulary. The core validator's contract doesn't change.

## For extension authors

1. Pick a dotted name with a domain prefix: `logistics.stellar`, `hardware.timing`, `legal.obligations`.
2. Ship a `.retro` snippet people can paste into their file's `@extension` block.
3. Document your block grammar in your extension's README — Tier-2 schema enforcement is coming but today's contract is human-readable.
4. Prefer block names your domain already uses. Don't prefix every block with your extension name; the `@extension` declaration handles namespacing.

## For Retro core maintainers

When a request comes in to add a new core block:

- **Universal** (applies to every system, every domain): candidate for core. `@header` is the current example — every agent benefits from a stable summary entrypoint.
- **Domain-specific** (stellar logistics, hardware, legal, games): this is an extension.
- **In doubt**: ship it as a standard extension first. Promote to core only if multiple unrelated domains start using the same block independently.

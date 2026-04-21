# Retro — Retrograde Programming Language

**Date:** 2026-04-09
**Status:** Design spec — awaiting implementation plan
**Author:** the developer + Claude (brainstormed collaboratively)

---

## 1. Vision

Retro is a retrograde programming language — a system where you start from the desired future state and work backwards toward implementation. A Retro program exists at all abstraction levels simultaneously. Refinement is additive. The program is valid and coherent at every stage.

The core insight: people think in terms of end goals ("I want an app that does X"). Traditional development forces them to start from the bottom (files, functions, boilerplate) and build up. Retro inverts this — you declare what must be true, then progressively refine toward reality, with a validator ensuring every layer satisfies the layers above it.

### Why This Matters for Agents

LLM agents today have no mechanism to detect when they've drifted from original intent. They write a spec, then write code, and if the code subtly violates the spec, nothing catches it until human review. Retro embeds the spec *in the code itself* — the intent chain is co-located with the implementation, and a validator can check alignment at every step.

This creates a self-correcting agent loop: write a layer, validate against layers above, fix violations, repeat. The agent converges on correct implementations because the goal posts are embedded in the program and enforced.

### Design Principles

- **Co-location over separation.** Intent, architecture, logic, and implementation live in one file, not scattered across Jira tickets, Google docs, and source code.
- **Additive refinement.** A program with only `@future` is complete. Adding `@shape` makes it more detailed. You never lose coherence by adding detail.
- **Constraint propagation.** Upper levels constrain lower levels. Changes at any level surface violations everywhere below.
- **Agent-native.** Designed for LLMs to write, validate, and iterate on. The language is the thinking scaffold.

---

## 2. The Language

**File extension:** `.retro`

### 2.1 Abstraction Levels

Every Retro program has up to four nested abstraction levels. Each is a strict refinement of the one above. A program is valid with any subset of levels filled, as long as filled levels are contiguous from the top.

| Level | Name | What It Captures | Validator Checks Against |
|-------|------|-----------------|-------------------------|
| 0 | `@future` | Guarantees, constraints, observable behaviors. Pure "what must be true." | Nothing — this is the root. |
| 1 | `@shape` | Module boundaries, data structures, interfaces. The topology of the system. | `@future` |
| 2 | `@flow` | Logic, algorithms, state transitions. How data moves and transforms. | `@shape` + `@future` |
| 3 | `@impl` | Real target-language code that fulfills everything above. | `@flow` + `@shape` + `@future` |

**Partial programs are valid.** A file with only `@future` is a complete Retro program. The validator checks whatever levels exist.

### 2.2 Core Syntax

```retro
system CollabWhiteboard {

  @future {
    guarantee convergence {
      description: "All clients converge to same canvas state"
      constraint: latency < 200ms
    }
    guarantee persistence {
      description: "No stroke data is lost"
      constraint: durability = crash_safe
    }
    behavior undo {
      scope: per_user
      depth: unbounded
    }
  }

  @shape {
    module Canvas {
      state: CRDT<VectorStroke[]>
      accepts: [StrokeEvent, UndoEvent]
      emits: [CanvasState]
    }
    module Sync {
      @version("websocket", active) {
        protocol: websocket
        direction: bidirectional
        participants: [Client[], Canvas]
      }
      @version("sse-polling", dormant, reason: "simpler but violates latency guarantee") {
        protocol: sse + http_post
        direction: unidirectional_push + request_response
      }
    }
  }

  @flow {
    on StrokeEvent from Client {
      merge(Canvas.state, event)
        -> validate(Canvas.state)
        -> broadcast(Sync, Canvas.state)
    }
    on UndoEvent from Client {
      pop(client.history)
        -> merge(Canvas.state, inverse(operation))
        -> broadcast(Sync, Canvas.state)
    }
  }

  @impl(target: typescript) {
    // Real TypeScript code here
    // Validated against all levels above
  }
}
```

### 2.3 Syntax Rules

- **`system`** is the root declaration. One per file. Names the thing being built.
- **Levels are nested blocks** inside `system`, not separate files. Co-location is mandatory.
- **`@future`** contains `guarantee` (with `description` + `constraint`) and `behavior` (with properties) declarations.
- **`@shape`** is the **ingredients list** — what building blocks exist, what specific technologies you're using for each, and how they connect. Contains `module` declarations with typed interfaces (`state`, `accepts`, `emits`, `protocol`, etc.). Modules can declare `serves: [guarantee_name, ...]` to explicitly map which `@future` guarantees they fulfill. `@version` blocks capture specific technology choices (Redis vs Postgres, websocket vs SSE, React vs Svelte) — the concrete ingredients for each building block.
- **`@flow`** contains event-driven transition chains using `on Event from Source { ... }` syntax with `->` chaining. Typed arrows (`-> TypeName ->`) can appear between chain steps to declare the data type crossing a module boundary.

#### Explicit Guarantee Mapping

Modules can declare which `@future` guarantees they serve:

```retro
module PriorityQueue {
  serves: [delivery, ordering]
  accepts: [IncomingNotification]
  emits: [RankedNotification]
}
```

When any module uses `serves:`, the validator switches from heuristic name matching (S007) to explicit mapping — every guarantee must appear in at least one module's `serves:` list. Invalid names are caught by S011.

#### Typed Arrows in @flow

Chain steps can include type annotations between arrows:

```retro
on StrokeEvent from Client {
  merge(Canvas.state, event)
    -> CRDTOperation
    -> validate(Canvas.state)
    -> ValidatedState
    -> broadcast(Sync, Canvas.state)
}
```

Types appear as capitalized identifiers without parentheses. The structural validator (S012) checks that each type appears in the upstream module's `emits` and the downstream module's `accepts`. Typed arrows are optional — plain `->` still works.

#### @flow Granularity

`@flow` captures **inter-module choreography**: what events trigger what transitions, and what typed data crosses module boundaries. It does not describe what happens inside a module (that belongs in `@impl`) or what modules exist (that belongs in `@shape`).

The test: if a chain step references internal state of a single module without crossing a module boundary, it is too concrete for `@flow`. If a chain step does not specify which modules are involved, it is too abstract.
- **`@impl(target: <language>)`** contains real code in the declared target language.

### 2.4 Annotations

Three annotation types augment the core levels:

#### `@version` — Coexisting Alternatives

Wraps alternative implementations within any block. Exactly one must be `active`; all others are `dormant` with a mandatory `reason`.

```retro
@version("name", active) { ... }
@version("name", dormant, reason: "why rejected") { ... }
```

**Rules:**
- Exactly one `active` version per block. The validator only checks the active version downward.
- Dormant versions are preserved but inert during normal validation.
- `reason` is mandatory on dormant versions.
- Versions are flat — no nesting (`@version` inside `@version` is illegal).
- Versions exist within a single level, not across levels.

**On change propagation:** When a higher level changes, the validator re-checks dormant versions and surfaces any that now satisfy the new constraints better than the active version.

#### `@delta` — Change History

Annotates any declaration with a timestamped record of what changed and why.

```retro
guarantee undo {
  scope: global
  @delta("2026-04-09: was per_user, changed to global — product decision")
}
```

Not enforced by the validator — serves as an embedded memory trail for agents.

#### `@history` — Decision Trail

Similar to `@delta` but captures broader decision context, not just individual changes.

```retro
@future {
  guarantee convergence {
    constraint: latency < 200ms
    @history("Considered 500ms, but user research showed perceived lag threshold is 250ms")
  }
}
```

### 2.5 Multi-Target Implementation

Multiple `@impl` blocks can coexist targeting different languages. They are peers, not layers — each is validated independently against `@future`/`@shape`/`@flow`.

```retro
system MySystem {
  @future { ... }
  @shape  { ... }
  @flow   { ... }

  @impl(target: typescript) {
    @version("react", active) { ... }
    @version("svelte", dormant, reason: "team prefers React") { ... }
  }

  @impl(target: cpp) {
    @version("juce", active) { ... }
  }

  @impl(target: python) {
    // Prototype / ML pipeline version
  }
}
```

The same guarantees, same shape, same flow — different realizations. The validator ensures all implementations satisfy the same abstract program.

---

## 3. The Validator

Two-layer verification: fast deterministic structural checks, then deeper LLM-powered semantic analysis.

### 3.1 Layer 1 — Structural (Deterministic)

A parser that understands Retro syntax and checks mechanical rules. No LLM needed. Instant, binary pass/fail.

| Code | Rule | Example Violation |
|------|------|-------------------|
| S001 | Every `@shape` module must map to at least one `@future` guarantee or behavior | `module Logging {}` — referenced by nothing above |
| S002 | Every `@flow` transition must reference modules declared in `@shape` | `on Event -> send(EmailService, ...)` — EmailService not in `@shape` |
| S003 | `@flow` events must match `accepts`/`emits` from referenced `@shape` modules | Flow sends `StrokeEvent` to module that doesn't accept it |
| S004 | Every `@version` block has exactly one `active` | Two active, or zero active |
| S005 | Dormant `@version` must have a `reason` | `@version("alt", dormant)` — no reason |
| S006 | `@impl` must declare a `target` language | `@impl { ... }` — missing target |
| S007 | No orphan declarations at `@future` | A guarantee that nothing in `@shape` or below references. Uses explicit `serves:` mapping when present, falls back to name matching. |
| S008 | `@delta` annotations must include timestamps | `@delta("changed this")` — when? |
| S009 | No nested `@version` blocks | Version inside a version |
| S010 | Levels must be contiguous from top | `@flow` present without `@shape` |
| S011 | Every `serves:` entry must match an existing `@future` guarantee | `serves: [delivry]` — typo, no such guarantee |
| S012 | Typed arrows must match `emits`/`accepts` of adjacent modules | `-> DataPacket ->` between modules where upstream doesn't emit `DataPacket` |

**Output format:**
```
STRUCTURAL CHECK: 2 errors, 1 warning

ERROR [S001] @shape:Canvas references guarantee "realtime" not declared in @future
ERROR [S004] @shape:Sync has 0 active versions (need exactly 1)
WARN  [S007] @future:persistence — no @shape module maps to this guarantee
```

**Structural errors block semantic checking.** Fix the skeleton first, then check meaning.

### 3.2 Layer 2 — Semantic (LLM-Powered)

An LLM reads pairs of adjacent levels and judges whether the lower level actually satisfies the upper level. Catches what a parser can't: logical inconsistencies, subtle violations, architectural mismatches.

**Prompt structure per check:**
```
Given this @future guarantee:
  [guarantee block]

And this @shape that claims to implement it:
  [shape block]

Does the shape satisfy the guarantee?
Respond with: PASS, WARN (satisfies but fragile), or FAIL (violates).
If WARN or FAIL, explain specifically what's wrong.
```

**Check pairs run:**
- `@future` -> `@shape` (does topology serve guarantees?)
- `@shape` -> `@flow` (does logic match module interfaces?)
- `@flow` -> `@impl` (does code match described logic?)
- `@future` -> `@impl` (ultimate check — does code serve original intent?)

**Output format:**
```
SEMANTIC CHECK: 1 fail, 1 warn

FAIL [M002] @future:convergence -> @flow
  broadcast(Sync, Canvas.state) is synchronous fan-out to N clients.
  At N > 50, likely violates latency < 200ms.
  Suggestion: consider async fan-out or pub/sub pattern.

WARN [M005] @shape:Canvas -> @impl
  CRDT declared in @shape but impl uses Y.js — verify Y.js CRDT
  semantics match your merge expectations.
```

### 3.3 Validation Loop

```
retro validate program.retro
  -> Layer 1 (structural) — instant
  -> if errors: STOP, report, agent fixes structural issues first
  -> Layer 2 (semantic) — LLM pass
  -> report all findings with codes + suggestions
  -> agent fixes, re-runs validation
  -> repeat until clean
```

### 3.4 Change Propagation

When any level is modified:
1. Validator re-checks all levels below against the changed level
2. Validator re-checks dormant `@version` blocks and surfaces any that now satisfy new constraints
3. Violations are reported with specific line references and suggestions

```
CHANGED @future:
-  guarantee undo.scope = per_user
+  guarantee undo.scope = global

ACTIVE VERSION VIOLATION:
  @shape line 12: module UndoStack (version "per-user-stack", active)
    ^ violates: undo.scope = global (module is user-scoped)

DORMANT VERSION MATCH:
  @shape line 18: module UndoStack (version "global-stack", dormant)
    SATISFIES: undo.scope = global
    suggestion: promote "global-stack" to active
```

---

## 4. The CLI

Primary interface for both humans and agents. The CLI is thin and deterministic — the calling agent provides LLM intelligence (Option 2 architecture).

### 4.1 Commands

```bash
# Create a new Retro program from natural language
retro init "real-time collaborative whiteboard with CRDT sync"
  # -> generates: whiteboard.retro with @future filled

# Validate (structural only — no LLM needed)
retro validate program.retro
retro validate program.retro --structural-only
retro validate program.retro --level @shape

# Fill the next empty level
retro refine program.retro
  # -> detects lowest empty level
  # -> agent generates, validator checks, loop until clean

# Fill a specific level
retro refine program.retro --level @flow

# Show program state
retro status program.retro
  # -> @future:  complete (3 guarantees, 1 behavior)
  # -> @shape:   complete (2 modules, 1 version choice)
  # -> @flow:    empty
  # -> @impl:    empty
  # -> validity: structural PASS, semantic PASS

# Extract @impl to real project files
retro emit program.retro --target typescript --out ./src
retro emit program.retro --target cpp --out ./native

# Show change history
retro delta program.retro

# Check dormant versions against current state
retro versions program.retro

# Compare two levels semantically
retro diff program.retro @future @impl
```

### 4.2 Key Workflows

**`retro init`** — Scaffolds a new `.retro` file with an empty `system` block and `@future` placeholder. The natural language prompt is stored as a comment at the top of the file. The *agent* reads the prompt and populates `@future` — the CLI doesn't call an LLM.

**`retro refine`** — The backward-pass engine. Conceptual workflow (agent + CLI together):
1. Agent calls `retro status` to see which levels are empty
2. Agent writes the next level into the `.retro` file
3. Agent calls `retro validate` — structural then semantic prompts
4. If violations, agent reads the output, fixes, and re-validates
5. Loop until clean

The CLI's role in `refine` is status reporting and validation. The agent does the writing and reasoning.

**`retro emit`** — Bridge to reality. Extracts `@impl` code into real project files. The `.retro` file remains the source of truth. Emitted code is a build artifact.

### 4.3 Full Build Flow

```bash
retro init "collaborative whiteboard"        # -> @future
# user reviews, adjusts
retro refine whiteboard.retro                # -> @shape
retro refine whiteboard.retro                # -> @flow
retro refine whiteboard.retro --target ts    # -> @impl
retro emit whiteboard.retro --out ./src      # -> real files
```

Four refinement passes from idea to codebase. Each validated against everything above.

### 4.4 Architecture Decision: Agent as LLM

The CLI does NOT call LLM APIs directly. The calling agent (Claude Code, Copilot, etc.) IS the LLM. The CLI provides:
- Structural validation (deterministic)
- Prompt generation for semantic validation (`retro prompt validate-semantic`)
- File parsing and status reporting
- Code emission

The agent calls CLI commands, reads output, makes decisions, edits `.retro` files, and re-validates. Intelligence lives in the agent. Rules live in the CLI.

---

## 5. Relay Synergy

> **Note:** This section documents observed architectural synergy between Retro and Relay (Tensorpunk's context flow protocol). Not a v1 dependency — both systems work standalone. Captured here to inform future integration decisions.

### 5.1 The Core Insight

Relay deposits context packages — self-contained artifacts that equip the next actor to continue work. Today these contain git diffs, changed files, decisions, and handoff notes.

A `.retro` file IS the ultimate context package. It contains not just what changed, but:
- What the system is supposed to be (`@future`)
- How it's structured (`@shape`)
- How it works (`@flow`)
- Whether it's currently consistent (validator state)
- What was tried and rejected (`@version` dormant blocks with reasons)
- What changed and why (`@delta` annotations)

### 5.2 Specific Integration Opportunities

**`.retro` files as Relay deposits.** When a session deposits a `.retro` file, the next session gets structured, validated, multi-level context — not just text.

**`@delta` annotations as structured deposits.** Each `@delta` is a decision with timestamp and rationale. Relay could index these as first-class searchable context.

**Semantic search over `@future` guarantees.** Relay's pgvector backend could embed and index `@future` blocks, enabling cross-project queries: "which systems guarantee sub-200ms latency?" "which systems use CRDTs?"

**Multi-agent `@impl` coordination.** Different agents write different `@impl` targets for the same Retro program. Relay coordinates who's working on what and deposits their progress.

**Relay-generated Retro programs.** Given enough accumulated context packages about a system (git diffs, decisions, architecture notes), Relay's orchestrator could potentially *synthesize* a `.retro` file — reverse-engineering `@future` guarantees from observed patterns. A system that has never been formally specified gets a retroactive formal specification derived from its history.

**Orchestrator as Retro health monitor.** `relay orchestrate` could report Retro program health across projects: which programs are consistent, which have unresolved violations, which dormant versions should be reconsidered.

### 5.3 Design Principle

Retro gives Relay *structure* — formal programs with levels and constraints instead of text dumps. Relay gives Retro *persistence and coordination* — shared, searchable, multi-agent context. They complete each other. Keep both systems cleanly independent so the integration surface is additive, not load-bearing.

---

## 6. Paradigm Properties

### 6.1 What Makes This New

This is not a spec format, a template system, or a code generator. It's a programming paradigm with properties that don't exist in traditional forward-progressive development:

- **The program is always complete.** At any level of refinement, the program is coherent and valid. There is no "half-built" state.
- **Intent is co-located with implementation.** The reason code exists (guarantee) lives in the same file as the code itself. Drift between intent and reality is mechanically detectable.
- **Change propagation is structural.** Modifying a constraint surfaces every downstream violation instantly. No manual tracing.
- **Rejected alternatives are preserved.** Dormant `@version` blocks maintain design decisions that traditional development loses.
- **The validator creates a self-correcting agent loop.** Write, validate, fix, repeat — converging on correctness because the constraints are embedded and enforced.

### 6.2 What This Is NOT

- **Not a replacement for programming languages.** `@impl` contains real code in real languages. Retro is the scaffold, not the building.
- **Not a visual tool or diagram system.** It's a textual language with formal structure.
- **Not dependent on any specific LLM.** The semantic validator layer uses whatever LLM is available. The structural layer needs no LLM at all.
- **Not a build system.** `retro emit` extracts code, but compilation/bundling/deployment is outside scope.

### 6.3 Open Research Questions

- **Can the validator detect emergent constraint violations?** (e.g., two guarantees that individually pass but conflict with each other)
- **What's the right granularity for `@flow`?** Too abstract and it's just restating `@shape`. Too detailed and it's pseudocode that duplicates `@impl`.
- **How does Retro handle cross-system dependencies?** (e.g., two `.retro` programs that share a module)
- **Can `@future` constraints be formally testable?** (e.g., generate property-based tests from guarantee declarations)
- **What's the relationship to formal methods?** Retro borrows ideas from refinement types and design-by-contract — how far can we push the formal verification angle?

---

## 7. Technical Decisions Summary

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Paradigm | Hybrid — agent fills levels, validator enforces constraints | Agent is creative (LLM strength), validator is rigorous (formal system strength) |
| Language | Custom syntax, not embedded DSL | Clean readable syntax; LLMs write domain-specific syntax better than builder chains |
| Validator | Two layers — deterministic structural + LLM semantic | Structural catches fast mechanical errors; semantic catches logical drift |
| CLI architecture | Thin deterministic CLI, agent provides LLM intelligence | Don't duplicate LLM orchestration; the calling agent already IS an LLM |
| Multi-target | Multiple `@impl` blocks as peers, independently validated | Natural consequence of language-agnostic upper levels |
| Change handling | Built into the validator — not a separate system | Co-location means the validator already knows the dependency graph |
| Relay integration | Future — not a v1 dependency | Both systems benefit but should stay cleanly independent |

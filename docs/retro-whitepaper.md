# Retro: Retrograde Programming for Agent-Native Software Development

**A whitepaper by Tensorpunk Labs**
**April 2026**

---

## Abstract

We introduce Retro, a retrograde programming language in which software is developed backwards — from a formal declaration of desired future state, through progressive refinement, toward concrete implementation. A Retro program co-locates all levels of abstraction (guarantees, architecture, logic, and code) in a single file, with a hybrid validator (deterministic structural checks + LLM-powered semantic analysis) ensuring that every lower level satisfies the levels above it.

Retro addresses a fundamental problem in agent-assisted software development: LLM agents have no mechanism to detect when their implementation has drifted from the original intent. By embedding intent directly in the program and enforcing it through validation at every refinement step, Retro creates a self-correcting development loop where agents converge on correct implementations because the constraints are co-located with the code and mechanically enforced.

This paper describes the language design, the validator architecture, the CLI tooling, and the paradigm's implications for multi-agent development workflows.

---

## 1. Motivation

### 1.1 The Forward-Progressive Assumption

Virtually all software development follows a forward-progressive model: start from requirements, produce an architecture, write code, verify against the original requirements. Each phase produces a separate artifact — requirements in a ticket tracker, architecture in a design document, implementation in source files — and the links between them exist only in the minds of the developers.

This model has well-known failure modes:

- **Intent decay.** The further implementation gets from the original requirement, the more likely it is to subtly violate it. Requirements say "sub-200ms latency"; the implementation uses synchronous fan-out that works at 10 clients but fails at 100. Nothing in the codebase records or enforces the latency requirement.

- **Change propagation blindness.** When a requirement changes, a human must manually trace through architecture and implementation to find every affected location. This is error-prone and time-consuming. Missed locations become latent bugs.

- **Lost design decisions.** Three architectures were considered; one was chosen. The other two, along with the reasoning for their rejection, are lost. When requirements later change in a way that would make a rejected architecture preferable, nobody remembers it existed.

### 1.2 The Agent Amplification Problem

These failure modes are amplified when LLM agents are involved in development. An agent given a specification will produce code that satisfies the spec *as the agent understands it*, but:

- The agent has no mechanism to verify its own implementation against the original intent.
- If the agent's implementation subtly drifts from the spec, nothing catches this until human review.
- Across multiple agent sessions, drift compounds — each session starts from the previous session's output, not from the original intent.

The result is a slow, undetectable divergence between what was asked for and what was built.

### 1.3 The Retrograde Hypothesis

What if we inverted the temporal direction of development?

Instead of starting from the bottom (files, functions, boilerplate) and building up toward the goal, we start from the goal and work backwards toward implementation. The end state is declared first, formally and precisely. Each subsequent step is a refinement — more concrete, but constrained by everything above it.

The key insight is that if intent, architecture, and implementation are *co-located in the same program* and a *validator* can check that lower levels satisfy upper levels, then:

1. Intent drift becomes mechanically detectable.
2. Change propagation becomes structural — modify a constraint, and the validator reports exactly what broke.
3. Design decisions are preserved as dormant alternatives that can be resurfaced when constraints change.

This is the Retro paradigm.

---

## 2. The Language

### 2.1 Abstraction Levels

A Retro program consists of up to four nested abstraction levels within a `system` declaration:

**Level 0: `@future`** — Guarantees, constraints, and observable behaviors. Pure declarations of what must be true about the system. No architectural decisions, no implementation details.

```retro
@future {
  guarantee convergence {
    description: "All clients converge to same canvas state"
    constraint: latency < 200ms
  }
  behavior undo {
    scope: per_user
    depth: unbounded
  }
}
```

**Level 1: `@shape`** — Module boundaries, data structures, and interfaces. The topology of the system — what components exist, what they accept and emit, how they relate.

```retro
@shape {
  module Canvas {
    state: CRDT<VectorStroke[]>
    accepts: [StrokeEvent, UndoEvent]
    emits: [CanvasState]
  }
}
```

**Level 2: `@flow`** — Logic, algorithms, and state transitions. How data moves through the modules defined in `@shape`, expressed as event-driven transition chains.

```retro
@flow {
  on StrokeEvent from Client {
    merge(Canvas.state, event)
      -> validate(Canvas.state)
      -> broadcast(Sync, Canvas.state)
  }
}
```

**Level 3: `@impl`** — Real code in a declared target language. The only level that contains language-specific syntax.

```retro
@impl(target: typescript) {
  // Actual TypeScript implementation
}
```

### 2.2 Partial Programs Are Valid

A Retro program is valid at any stage of refinement, provided filled levels are contiguous from the top. A file containing only `@future` is a complete program — it declares what the system must be. Adding `@shape` adds architectural detail without invalidating the program. This property — **additive refinement** — means there is no "half-built" state.

### 2.3 Annotations

Three annotation types augment the core levels:

**`@version`** — Coexisting alternatives within any block. Exactly one version is `active`; others are `dormant` with a mandatory rejection reason.

```retro
@version("websocket", active) { protocol: websocket }
@version("sse-polling", dormant, reason: "violates latency guarantee") {
  protocol: sse + http_post
}
```

**`@delta`** — Timestamped change records attached to any declaration, capturing what changed and why.

**`@history`** — Broader decision context explaining the reasoning behind a design choice.

### 2.4 Multi-Target Implementation

Because `@future`, `@shape`, and `@flow` are language-agnostic, multiple `@impl` blocks can coexist targeting different languages. Each is validated independently against the same abstract program:

```retro
@impl(target: typescript) { /* web version */ }
@impl(target: cpp)        { /* performance-critical version */ }
@impl(target: python)     { /* prototype / ML pipeline */ }
```

The same guarantees, architecture, and logic — different realizations. The validator ensures all implementations satisfy the same contract.

---

## 3. The Validator

The validator is the mechanism that makes Retro more than a structured comment format. It has two layers.

### 3.1 Layer 1: Structural Validation (Deterministic)

A parser that checks mechanical rules without LLM involvement. Fast, cheap, binary pass/fail.

Representative rules:
- Every `@shape` module must map to at least one `@future` guarantee
- Every `@flow` transition must reference modules declared in `@shape`
- Exactly one `active` version per `@version` group
- Dormant versions must include a rejection reason
- Levels must be contiguous from the top

Structural errors block semantic validation. The skeleton must be sound before checking meaning.

### 3.2 Layer 2: Semantic Validation (LLM-Powered)

An LLM evaluates whether lower levels *actually satisfy* upper levels — the judgment call that a parser cannot make.

The validator runs pairwise checks between adjacent levels and skip-level checks from `@future` directly to `@impl`:

- Does this `@shape` topology serve the `@future` guarantees?
- Does this `@flow` logic match the `@shape` module interfaces?
- Does this `@impl` code implement the `@flow` transitions?
- Does this `@impl` code ultimately serve the `@future` intent?

Each check produces a PASS, WARN (satisfies but fragile), or FAIL (violates) with a specific explanation and suggestion.

### 3.3 The Self-Correcting Loop

The two layers create an agent feedback loop:

1. Agent writes the next level of the program
2. Structural validator catches mechanical errors instantly
3. Agent fixes structural errors
4. Semantic validator catches logical drift
5. Agent fixes semantic violations
6. Repeat until all checks pass

This loop is the core value proposition for agent-assisted development. The agent is creative (it generates each level), but the validator is adversarial (it catches when the agent's output violates constraints declared above). The constraints are not in a separate document that the agent might forget — they are in the same file, mechanically checked.

### 3.4 Change Propagation

When any level is modified, the validator re-checks all levels below. Additionally, dormant `@version` blocks are re-evaluated — the validator can surface a previously rejected alternative that now satisfies the new constraints:

```
CHANGED @future: undo.scope = per_user -> global

ACTIVE VERSION VIOLATION:
  @shape:UndoStack (version "per-user-stack", active)
    violates: undo.scope = global

DORMANT VERSION MATCH:
  @shape:UndoStack (version "global-stack", dormant)
    satisfies: undo.scope = global
    suggestion: promote "global-stack" to active
```

This is a capability that no existing development tool provides: the system remembers rejected designs and tells you when they become viable again.

---

## 4. CLI and Agent Integration

### 4.1 Design Philosophy

The Retro CLI is thin and deterministic. It does not call LLM APIs. The calling agent (Claude Code, GitHub Copilot, or any LLM-powered tool) IS the LLM. The CLI provides:

- Structural validation (deterministic, instant)
- Prompt generation for semantic validation
- File parsing and status reporting
- Code emission from `@impl` to real project files

### 4.2 Core Workflow

```bash
retro init "collaborative whiteboard"     # Scaffold .retro file
# Agent populates @future, user reviews
retro validate whiteboard.retro           # Structural check
# Agent populates @shape
retro validate whiteboard.retro           # Check @shape against @future
# Agent populates @flow
retro validate whiteboard.retro           # Check @flow against @shape + @future
# Agent populates @impl
retro validate whiteboard.retro           # Check all levels
retro emit whiteboard.retro --out ./src   # Extract real code
```

Four refinement passes from natural language to working codebase. Each pass validated against everything above.

### 4.3 The `.retro` File as Source of Truth

After `emit`, the generated source files are build artifacts. The `.retro` file is the source of truth. Changes flow from `.retro` to emitted code, not the reverse. This ensures the intent chain is never bypassed.

### 4.4 Agent Topology: The Design/Implementation Boundary

A critical architectural insight emerges from practice: Retro's abstraction levels have fundamentally different parallelism profiles, creating a natural boundary between serial design and parallel implementation in multi-agent systems.

**Design levels (@future → @shape → @flow) require single-agent, serial execution.** These levels are tightly coupled design decisions — a guarantee informs which modules exist, which informs how they connect in flow. Each level constrains the next through cross-references: `serves:` links modules to guarantees, typed arrows reference `emits`/`accepts` from @shape, flow transitions reference modules by name. Splitting design across multiple agents would destroy the cross-level coherence that makes Retro work. One agent must hold the full design model in context.

**Implementation (@impl file blocks) decomposes into independent parallel work units.** By the time @flow is complete, every module has a fully specified contract: what it serves, what it accepts, what it emits, and how it participates in the choreography. Each `file "path" { }` block in @impl is an independent compilation unit — it can be implemented by a separate agent that receives only the design context relevant to its scope.

```
@future ──→ @shape ──→ @flow    (single agent, serial)
                          │
                          ▼
              ┌───────────┼───────────┐
              ▼           ▼           ▼
         file "a.py"  file "b.py"  file "c.py"   (subagents, parallel)
              │           │           │
              └───────────┼───────────┘
                          ▼
                    validate           (single agent, convergence)
```

This maps directly to the DAG (Directed Acyclic Graph) execution model that has proven effective in distributed systems. The design phase produces a specification graph; the implementation phase executes that graph with maximum parallelism; the validation phase converges back to single-agent to check cross-level coherence.

**The practical implication:** Retro is the planner, DAG is the executor. The `.retro` file's design levels define the task graph; each file block becomes a DAG node with clear inputs (module spec, types, guarantees) and outputs (implementation code). This is not a bolted-on workflow — it falls out naturally from the language structure. The levels above @impl are the specification that makes parallel implementation safe, because each subagent knows exactly what contract it must satisfy.

---

## 5. Paradigm Properties

### 5.1 Comparison to Existing Approaches

| Property | Traditional Dev | Design-by-Contract | Retro |
|----------|----------------|-------------------|-------|
| Intent location | External (tickets, docs) | Method pre/postconditions | `@future` — co-located, system-level |
| Architecture location | External (diagrams, docs) | Not captured | `@shape` — co-located, validated |
| Change impact | Manual tracing | Method-level only | Structural — full system, instant |
| Rejected alternatives | Lost | N/A | `@version` dormant — preserved, resurfaceable |
| Agent drift detection | Human review | Runtime assertions | Validator — pre-deployment, LLM-powered |
| Multi-target | Separate codebases | N/A | Multiple `@impl` blocks, same abstract program |

### 5.2 What Retro Is Not

- **Not a replacement for programming languages.** `@impl` contains real code. Retro is the scaffold, not the building.
- **Not a visual or diagramming tool.** It is a textual language with formal structure.
- **Not dependent on any specific LLM.** The semantic layer uses whatever model is available. The structural layer needs no model.
- **Not a build system.** Code emission is in scope; compilation is not.

### 5.3 Theoretical Connections

Retro draws from several established ideas while combining them in a novel way:

- **Refinement types** (Freeman & Pfenning, 1991) — types that refine more general types with additional constraints. Retro's levels are analogous: each level refines the one above.
- **Design by contract** (Meyer, 1986) — pre/postconditions on methods. Retro extends this from method-level to system-level, and from runtime to design-time.
- **Stepwise refinement** (Wirth, 1971) — decomposing programs through successive refinement. Retro inverts the direction: refinement proceeds from abstract future state to concrete implementation, not from concrete primitives to abstract goals.
- **Literate programming** (Knuth, 1984) — co-locating explanation with code. Retro co-locates *intent* with code, making the explanation mechanically verifiable.
- **E-Prime and General Semantics** (Korzybski, 1933; Bourland, 1965) — E-Prime eliminates all forms of "to be" from English, forcing speakers to describe processes and behaviors rather than making identity claims ("the system is fast" becomes "the system responds within 200ms"). Retro's upper levels exhibit a structural form of E-Prime — not by rule, but by syntax design. See Section 5.4.

### 5.4 The E-Prime Property

An observation that emerged from practice, not from intentional design: Retro's abstraction levels form a natural **E-Prime gradient**.

E-Prime, proposed by D. David Bourland Jr. and popularized by Robert Anton Wilson in *Quantum Psychology* (1990), removes all forms of "to be" from language. The motivation comes from Alfred Korzybski's General Semantics: "is" creates false identification between map and territory. "The electron is a wave" and "the electron is a particle" both claim identity — E-Prime forces "the electron behaves as a wave" and "the electron behaves as a particle," which can both hold simultaneously.

Wilson connects this to computing through the GIGO principle: if your language allows vague identity claims, your specifications will contain vague identity claims, and your implementations will embody those vague claims as subtle bugs. Garbage language in, garbage software out.

Retro's levels exhibit E-Prime properties in direct proportion to their abstraction:

**`@future` (strongly E-Prime):** The `guarantee` syntax takes a `description` (what it does) and a `constraint` (what must hold). There is no slot for identity. You cannot naturally write "the system is fast" — the syntax pushes toward `constraint: latency < 200ms`. Guarantees describe behaviors and measurable properties, not essences.

**`@shape` (mostly E-Prime):** Modules are defined by `accepts` and `emits` — behavioral contracts. A module is what it does, not what it "is." You could replace the entire internals and the shape remains valid as long as the behavioral interface holds.

**`@flow` (completely E-Prime):** Pure process descriptions. Events trigger transformations that produce outputs. The `->` chain syntax is inherently processual — nothing "is" anything, things *flow*. This level contains zero identity claims by construction.

**`@impl` (not E-Prime):** Real code requires identity operations: `===`, `typeof`, `instanceof`. At the implementation level, you must make concrete identity assignments — this is where the map becomes the territory, necessarily.

This gradient is not enforced by parser rules. It emerges from the syntax design. The upper levels make identity claims syntactically uncomfortable and behavioral descriptions syntactically natural. This has a concrete engineering benefit: specifications written in Retro's upper levels tend toward measurable, testable claims rather than vague identity assertions — reducing the GIGO effect that Wilson identified at the foundation of confused thinking.

---

## 6. Future Directions

### 6.1 Context Flow Integration

Retro programs are natural artifacts for context flow systems — protocols that manage shared context across agent sessions. A `.retro` file contains not just code but the full intent chain: what was guaranteed, how it was architected, what was tried and rejected, and what changed along the way. This makes `.retro` files exceptionally rich context packages for multi-session, multi-agent workflows.

### 6.2 Cross-System Dependencies

The current design addresses single-system programs. Real software involves dependencies between systems. A future extension might allow `@future` guarantees to reference guarantees from other `.retro` programs, enabling cross-system constraint checking.

### 6.3 Formal Testability

`@future` constraints expressed in a sufficiently formal subset could generate property-based tests automatically. A guarantee like `constraint: latency < 200ms` could produce a benchmark test; `constraint: durability = crash_safe` could produce a chaos-engineering scenario.

### 6.4 Emergent Constraint Detection

The current validator checks individual constraints independently. A more sophisticated analysis could detect emergent conflicts — two guarantees that individually pass but are impossible to satisfy simultaneously.

---

## 7. Conclusion

Retro proposes that the temporal direction of software development matters. By starting from declared future state and working backwards through constrained refinement, we gain properties that forward-progressive development cannot provide: co-located intent, structural change propagation, preserved design alternatives, and mechanical drift detection.

These properties are particularly valuable in agent-assisted development, where the risk of silent divergence between intent and implementation is highest. Retro's hybrid validator — deterministic structural checks combined with LLM-powered semantic analysis — creates a feedback loop that keeps agents honest without requiring human review at every step.

The paradigm is early. The research questions are open. But the core insight — that a program which exists at all abstraction levels simultaneously, with downward constraint enforcement, produces fundamentally different development dynamics than one built bottom-up — is, we believe, worth exploring seriously.

---

**Tensorpunk Labs** — tensorpunk.com

*This document describes the Retro language as designed in April 2026. Implementation is in progress.*

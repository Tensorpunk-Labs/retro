---
name: retro
description: Use when building a new system with Retro, creating .retro files, or when the user says "use retro", "build backwards", "start from guarantees", or mentions .retro files. Guides retrograde development — from guarantees to code.
---

# Retro — Retrograde Development Workflow

Build software backwards. Start from what must be true. End with code that satisfies it.

Retro is a programming language for AI agents — not humans. You write the `.retro` file guided by this skill. The user declares intent; you structure it into levels; the validator enforces consistency.

**Retro is not ceremony. It is the paradigm.** Never suggest skipping levels, "backfilling later," or "just writing the code directly." The guarantees ARE the speed — they prevent drift where code subtly violates intent. Every shortcut you take is a bug you ship. When this skill is active, ALL code flows through a `.retro` file: guarantees first, then ingredients, then choreography, then code. No exceptions.

## Before You Begin — Find the CLI

Run this discovery script to locate the Retro CLI. It tries multiple paths automatically:

```bash
# Discovery — run this first, use whatever works
for p in \
  "$(command -v retro 2>/dev/null)" \
  "$(npm root -g 2>/dev/null)/@retro-lang/cli/dist/index.js" \
  "$(find "${HOME}" -maxdepth 5 -path "*/retro/packages/cli/dist/index.js" -print -quit 2>/dev/null)" \
  "$(find /tmp -maxdepth 4 -path "*/retro/packages/cli/dist/index.js" -print -quit 2>/dev/null)"; do
  [ -n "$p" ] && [ -f "$p" ] && echo "FOUND: $p" && break
done
```

If nothing is found, clone and build:
```bash
git clone https://github.com/tensorpunk-labs/retro /tmp/retro
cd /tmp/retro && npm install && npm run build
# CLI is now at /tmp/retro/packages/cli/dist/index.js
```

**Using the CLI:** Each bash call is a fresh shell — aliases don't persist. Always inline the full path:

```bash
node /path/to/retro/packages/cli/dist/index.js validate file.retro
```

Or use a compound command:
```bash
R="node /path/to/retro/packages/cli/dist/index.js" && $R validate file.retro
```

Throughout this skill, `retro` means the full node command above. Substitute it everywhere.

Do not proceed until you can run the CLI.

## The Workflow

Five stages. Validate between each. Never skip a level.

```
@future (guarantees) → validate → @shape (ingredients) → validate → @flow (choreography) → validate → @impl (code) → validate → emit
```

---

### Stage 1: Understand & Init

Ask the user what they're building, or accept their prompt.

```bash
retro init "the user's description"
```

Open the scaffolded `.retro` file.

**HARD GATE — Viz offer (ask and WAIT):**

Ask this question. Then STOP. Do not write another word. Do not start Stage 2. Do not say "Either way" or "In the meantime" or proceed in any form. Your message ends with the question mark.

> "I'll build this backwards — starting from what must be true, then working down to code. I'll validate between each level.
>
> Want to watch this being built in a live dashboard? I can launch a visual companion (experimental — shows the four core blocks as a crystal shape evolving and an architecture graph) in your browser."

**If the user says yes:** Launch the viz server FIRST, confirm it's running, THEN proceed.
```bash
retro viz <file> &
```

**If the user says no:** Proceed without the dashboard.

**NEVER use "Either way" after asking a question. If you ask, you wait. Asking a question while simultaneously proceeding makes the question meaningless and wastes the user's response.**

---

### Stage 2: @future — Declare Guarantees

**Think backwards:** "What MUST be true when this system is finished?"

Write `guarantee` blocks with measurable constraints:

```retro
@future {
  guarantee responsiveness {
    description: "UI responds within 100ms"
    constraint: latency < 100ms
  }
  behavior export {
    scope: per_document
    format: markdown
  }
}
```

**Rules:**
- Every guarantee needs a measurable `constraint:` — reject vague claims like "the system is fast"
- Behaviors describe observable actions the system performs
- Ask the user: "What are the non-negotiable constraints? Performance targets? Safety requirements?"

**Gate:** Run `retro validate <file>` — fix any errors before proceeding.

---

### Stage 3: @shape — Choose Your Ingredients

**For each guarantee, ask:** "What building block makes this guarantee true?"

Create modules with specific technology choices:

```retro
@shape {
  module Cache {
    serves: [responsiveness]
    accepts: [Query]
    emits: [Result]
    @version("redis", active) {
      backend: redis
      strategy: write_through
    }
    @version("in-memory", dormant, reason: "won't survive restarts") {
      backend: Map
    }
  }
}
```

**Rules:**
- Every module MUST have `serves: [guarantee_names]` — no orphan modules
- Name specific technologies: "redis", "postgres", "react" — not "database" or "frontend"
- `accepts:` and `emits:` declare the data contract
- Use `@version` blocks for technology alternatives — dormant versions need a reason
- Ask the user: "What specific tech are you using? Redis? Postgres? React? Name it."

**Key principle:** @shape is the ingredients list. Modules are the recipe structure. @version blocks are specific ingredient choices.

**Gate:** Run `retro validate <file>` — fix any errors before proceeding.

---

### Stage 4: @flow — Wire the Choreography

**Define how data flows between modules — not inside them.**

```retro
@flow {
  on UserQuery from Client {
    lookup(Cache, query)
      -> Result
      -> render(UI, data)
  }
}
```

**Rules:**
- Use typed arrows (`-> TypeName ->`) at module boundaries to declare what data crosses
- @flow is inter-module choreography ONLY:
  - Step references only one module's internal state → too concrete (belongs in @impl)
  - Step doesn't specify which modules are involved → too abstract (restate it)
- Ask: "What events trigger transitions between your modules? What type of data crosses each boundary?"

**Gate:** Run `retro validate <file>` — fix any errors before proceeding.

---

### Stage 5: @impl — Write the Code

**HARD GATE — Viz check before @impl:**

If the viz dashboard is NOT already running, ask the user and STOP. Do not write @impl code. Do not say "Either way." Your message ends with the question.

> "Before I write @impl — want to watch in the live viz dashboard? The crystal shape fills as implementation is added. I can launch it in the background."

Wait for the response. If yes, launch viz first. If no, proceed.

If the viz is already running from Stage 1, skip this gate.

---

Now write real code. You know exactly what to build:
- What guarantees each module serves (from `serves:`)
- What types each module handles (from `accepts:`/`emits:`)
- What data flows between modules (from @flow typed arrows)
- What specific technologies to use (from @shape properties and @version blocks)

```retro
@impl(target: typescript) {
  // Real TypeScript code here
  // Guided by all levels above
}
```

#### Agent Topology: Single-Agent Design, Parallel Implementation

**@future through @flow MUST be single-agent.** These levels are tightly coupled design decisions — a guarantee informs which modules exist, which informs how they connect in flow. Splitting design across agents loses the coherence that makes Retro work.

**@impl is naturally parallel (DAG-ready).** Each `file` block is an independent compilation unit. The modules are defined, interfaces locked by @shape, choreography locked by @flow. Each file block can be implemented by a separate subagent that receives:
- The module spec it serves (from @shape)
- The types it accepts/emits
- The guarantees it must satisfy (from `serves:`)
- The flow choreography it participates in (from @flow)

```
@future ──→ @shape ──→ @flow    (single agent, serial — design coherence)
                          │
                          ▼
              ┌───────────┼───────────┐
              ▼           ▼           ▼
         file "a.py"  file "b.py"  file "c.py"   (subagents, parallel DAG)
              │           │           │
              └───────────┼───────────┘
                          ▼
                    validate + viz     (single agent, convergence)
```

**When to use subagents for @impl:**
- Multi-file mode with 3+ file blocks — dispatch one subagent per file
- Each subagent gets the full @future/@shape/@flow context plus its specific file block spec
- A convergence step validates the complete .retro after all subagents finish
- For single-file or small (1-2 file) impls, stay single-agent

**Gate:** Run `retro validate <file>` — full structural check + review semantic prompts.
- Structural errors: fix before proceeding
- Semantic WARN: review, justify or fix
- Semantic FAIL: must fix

**Extract working code:**
```bash
retro emit <file> --out <directory>
```

**Multi-file mode:** If your system has multiple modules that should be separate files, use `file` blocks:

```retro
@impl(target: typescript) {
  file "src/server.ts" {
    // server setup code
  }
  file "src/routes.ts" {
    // route handlers
  }
}
```

For simple single-file outputs (HTML widgets, scripts), write code directly in `@impl` without `file` blocks.

**Back-reference comments (convention, optional).** When a file block contains real code, include one short `@retro:` comment at the top of the file body pointing at the module this file implements. The comment is preserved verbatim by `retro emit`, so an agent reading the emitted source can grep `@retro:` to navigate back to the `.retro` spec without hunting.

```retro
file "src/auth/session.py" {
  # @retro: Auth.TokenStore · serves user_verifiable_offline_n_days
  def verify_session(token):
      ...
}
```

**Use sparingly.** File-top only — or above a major class if a file has more than one symbol. NOT above every function. Noise kills the signal. Skip entirely if the file only has one small utility and the `.retro` is obviously nearby.

---

## Discipline — Non-Negotiable Rules

| Rule | Why |
|------|-----|
| Never skip a level | Each level constrains the next. Skipping loses constraints. |
| Validate between every level | Catches problems before they compound. |
| Guarantees must be measurable | Vague guarantees cannot be validated. |
| Every module must serve a guarantee | Orphan modules are dead weight. Use `serves:` |
| Typed arrows at module boundaries only | Intra-module flow belongs in @impl. |
| @shape is ingredients — name specific technologies | Abstract @shape produces vague @impl produces drift. |
| Dormant @version needs a reason | Preserve decision context for future requirements changes. |
| Single-agent through @flow, parallel at @impl | Design levels need coherence; file blocks are independent work units. |
| If you ask a question, STOP and wait | Never say "Either way" or proceed while asking. A question you don't wait for is noise. |

## Error Recovery

If `retro validate` fails:

- **Parse errors:** Fix syntax in the .retro file, re-validate.
- **S007 (orphan guarantee):** A guarantee is not served by any module. Add `serves: [name]` to the responsible module.
- **S011 (bad serves name):** Typo in a serves list — the guarantee name doesn't exist in @future.
- **S012 (typed arrow mismatch):** A type in a flow arrow isn't in the upstream module's emits or downstream module's accepts. Fix the type name or update the module's emits/accepts.
- **S002 (unknown module ref):** A flow step references a module not declared in @shape. Add the module or fix the name.
- **S013 (duplicate file path):** Two file blocks in the same @impl have the same path. Rename one.
- **Semantic WARN/FAIL:** Review the specific prompt. Fix the violation or justify why it's acceptable.

## Quick Reference

```bash
retro init "prompt"                    # Scaffold .retro file
retro validate <file>                  # Structural + semantic check
retro validate <file> --structural-only  # Skip semantic prompts
retro status <file>                    # Show which levels are filled
retro emit <file> --out <dir>          # Extract @impl to real files
retro versions <file>                  # List all @version blocks
retro delta <file>                     # Show change annotations
```

## Language Syntax Reference

### Levels
```
system Name {
  @future { guarantee name { ... } behavior name { ... } }
  @shape  { module Name { serves: [...] accepts: [...] emits: [...] } }
  @flow   { on Event from Source { step(args) -> Type -> step(args) } }
  @impl(target: lang) { real code }                        // single-file mode
  @impl(target: lang) { file "src/a.ts" { ... } file "src/b.ts" { ... } }  // multi-file mode
}
```

### Annotations
```
@version("name", active/dormant, reason: "...") { properties }
@delta("timestamp: what changed")
@history("reasoning behind a decision")
```

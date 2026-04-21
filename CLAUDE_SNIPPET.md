> **Preferred:** Install as a Claude Code plugin instead of copying this snippet:
> ```
> /plugin marketplace add tensorpunk-labs/retro
> /plugin install retro@tensorpunk-labs-retro
> ```
> This gives you the guided `/retro` workflow. The snippet below is a fallback for environments without plugin support.

# Retro — Add This to Your CLAUDE.md

Copy this section into your global `~/.claude/CLAUDE.md` or your project's `CLAUDE.md` to teach any Claude Code session how to use Retro.

---

## Retro — Retrograde Programming Language

**IMPORTANT: Only use Retro when the user explicitly asks for it, invokes a Retro skill, or mentions `.retro` files. Do NOT suggest or default to Retro for normal development tasks.**

Retro is a meta-programming language for building software **backwards** — from guarantees to code. A `.retro` file co-locates 4 abstraction levels in one program, with a validator ensuring each level satisfies the levels above.

### Abstraction Levels
| Level | Purpose | Example |
|-------|---------|---------|
| `@future` | Guarantees, constraints, behaviors | `guarantee latency { constraint: p99 < 200ms }` |
| `@shape` | The ingredients — modules, tech choices, interfaces | `module Cache { serves: [speed] accepts: [Query] emits: [Result] }` |
| `@flow` | Event transitions, data pipelines | `on Query -> lookup(Cache) -> respond(Client)` |
| `@impl` | Real code in any target language | Actual TypeScript, Python, C++, HTML |

### Annotations
- `@version("name", active/dormant, reason: "...")` — Coexisting design alternatives. One active per block. Dormant versions preserve rejected designs with reasons.
- `@delta("timestamp: what changed")` — Change history on any declaration.
- `@history("reasoning")` — Decision trail capturing why a choice was made.

### CLI Commands

The CLI is at `packages/cli/dist/index.js` in the Retro repo. It's NOT on PATH — use the full node path:

```bash
# Find or clone the repo, then:
RETRO="node /path/to/retro/packages/cli/dist/index.js"

$RETRO init "your app idea"              # Scaffold a new .retro file
$RETRO validate program.retro            # Run structural + semantic checks
$RETRO validate program.retro --structural-only  # Skip semantic prompts
$RETRO emit program.retro --out ./src    # Extract @impl to real files
$RETRO viz program.retro                 # Launch visual companion dashboard
$RETRO status program.retro              # Show which levels are filled
$RETRO versions program.retro            # List all @version blocks
$RETRO delta program.retro               # Show change annotations
```

**Note:** Aliases don't persist between Claude Code bash calls. Always inline the full path or define `RETRO=...` at the start of each compound command.

### Development Workflow
1. `retro init` — scaffold from a natural language prompt
2. Fill `@future` — declare what must be true (guarantees + constraints)
3. `retro validate` — check structural consistency
4. Fill `@shape` — declare your ingredients: what building blocks exist, what specific technologies you're using for each, use `serves:` to map to guarantees, use `@version` for technology alternatives
5. `retro validate` — check @shape satisfies @future
6. Fill `@flow` — declare event transitions between modules
7. `retro validate` — check @flow satisfies @shape + @future
8. Fill `@impl` — write real code, guided by all levels above
9. `retro validate` — full check, review semantic prompts
10. `retro emit` — extract working code to project files

### When to Use Retro
- **New system design** where guarantees/constraints matter
- **Variant management** — co-developing multiple versions of a system with `@version`
- **Preventing spec drift** — guarantees stay co-located with implementation
- **Architectural decisions** — `.retro` files as living decision records

### Key Rules
- **Partial programs are valid.** A file with only `@future` is a complete program.
- **The `.retro` file is the source of truth.** Emitted code is a build artifact.
- **Validate between levels.** Don't skip validation — it catches real bugs.
- **@version needs a reason.** Every dormant version must explain why it was rejected.
- **@impl preserves raw code.** HTML, JS, Python — whatever you put in @impl comes out exactly as written.

### Multi-Target Support
Multiple `@impl` blocks for different languages, all validated against the same `@future`/`@shape`/`@flow`:
```retro
@impl(target: typescript) { /* web version */ }
@impl(target: python) { /* CLI version */ }
@impl(target: cpp) { /* performance version */ }
```

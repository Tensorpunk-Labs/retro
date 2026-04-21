# Dogfood Report: How Claude Felt Using Retro the First Time

**Date:** 2026-04-09
**System tested:** NotificationService (3 levels: @future, @shape, @flow)
**Tester:** Claude Opus 4.6 (the LLM that co-designed and built Retro)

---

## What Worked — Genuinely Different From Normal Development

### 1. The Backwards Pull
Writing `@future` first created a gravitational pull downward. Instead of "what should I build?" the question became "what HAS to exist for these guarantees to be true?" The constraint `delivery_rate > 99.9` immediately disqualified the in-memory heap option before I even reached `@shape`. Guarantees eliminated options before I considered them. That felt faster and more decisive than the usual forward-progressive weighing of alternatives.

### 2. Spatial Constraint Checking
With all levels co-located, I was checking interface compatibility *spatially* — glancing 30 lines up to verify that PriorityQueue `emits: [RankedNotification]` and Dispatcher `accepts: [RankedNotification]`. In normal development, this verification requires context-switching to a separate spec document or holding interfaces in memory. Co-location made it automatic.

### 3. The Validator Caught a Real Gap
The S007 warning on `ordering` was genuinely useful. I had PriorityQueue with `score: priority_weight_plus_timestamp` which *implicitly* handles ordering, but nothing in `@shape` explicitly guarantees FIFO within the same priority level. Redis sorted sets with identical scores don't guarantee insertion order. That's a real architectural bug the validator surfaced from a simple heuristic check.

### 4. Forced Decision Documentation via @version
Writing `reason: "vendor lock-in, higher latency, but handles mobile push natively"` for dormant Firebase version forced deeper analysis than usual. The "but" clause captures a genuine strength of the rejected option. Normal development loses this reasoning entirely. The fact that the validator can resurface dormant versions when requirements change gives these rejection reasons ongoing value.

### 5. The Momentum Effect
Each completed level created natural pull toward the next. "I said delivery_rate > 99.9 — so what architecture makes that true?" leads directly to `@shape`. "I have PriorityQueue accepting IncomingNotification — so what's the data flow?" leads directly to `@flow`. The paradigm creates its own forward momentum despite being "backwards."

---

## Gaps Identified — Real Friction Points

### Gap 1: @flow Granularity Is Undefined
**Problem:** `@flow` has no clear guidance on how abstract or concrete chain steps should be. I wrote `enqueue(PriorityQueue.state, notification) -> rank(PriorityQueue.state) -> dispatch(Dispatcher, next(PriorityQueue.state))` and wasn't sure if that was the right level of detail.

**The tension:** Too abstract → it's just restating what `@shape` already says (modules accept/emit types). Too concrete → it becomes pseudocode that duplicates `@impl`. The sweet spot is unclear.

**Possible fix:** Define @flow's purpose more precisely. Maybe: "@flow captures the *event-driven transitions and data dependencies between modules* — not what happens inside a module (that's @impl), but what triggers what and what data crosses module boundaries." This would make @flow about inter-module choreography, not intra-module logic.

### Gap 2: The @flow → @impl Cliff
**Problem:** `@future` → `@shape` → `@flow` is a smooth gradient of increasing detail. Each step adds maybe 2x the specificity of the previous. But `@flow` → `@impl` is a 10x jump. You go from `enqueue(PriorityQueue.state, notification)` to actual TypeScript with Redis clients, connection pooling, error handling, async/await, types, imports.

**Why it matters:** This cliff is where agents are most likely to drift from intent. The upper three levels provide tight guardrails close together. Then suddenly there's a huge gap where most of the actual complexity lives.

**Possible fixes:**
- Add an intermediate level `@sketch` or `@pseudo` between `@flow` and `@impl` — typed pseudocode with signatures but no full implementation
- Give `@impl` internal structure — `@impl.types`, `@impl.interfaces`, `@impl.body` — so the implementation itself is layered
- Accept the cliff and rely on the `@future` → `@impl` skip-level semantic check as the safety net

### Gap 3: Circular Self-Validation
**Problem:** When I wrote `@shape` and then evaluated "does my `@shape` satisfy my `@future`?", I was both writer and checker. Of course I thought it satisfied the guarantees — I just wrote it to do exactly that. The semantic validator's power is diminished when the same LLM writes and evaluates.

**Why it matters:** The whole point of the semantic layer is catching drift that the writer doesn't notice. If the writer IS the evaluator, subtle biases carry through. "I know what I meant by this, so it looks right to me."

**Possible fixes:**
- Multi-agent validation: Agent A writes levels, Agent B evaluates semantic prompts. Different context = fresh eyes.
- Adversarial prompting: The semantic prompt could be restructured to encourage the evaluator to find problems rather than confirm correctness. "Find at least one potential violation or weakness" framing.
- Time-delayed validation: Write all levels, then validate later (or in a different session) when the writing context has faded.

### Gap 4: No Cross-Module Type Flow in @flow
**Problem:** When PriorityQueue emits a RankedNotification and Dispatcher accepts it, the `@flow` chain `rank(PriorityQueue.state) -> dispatch(Dispatcher, ...)` implies data flows between them. But the TYPE of what flows isn't explicit in the chain syntax. The `->` arrow just means "then" — it doesn't say "the output of rank is a RankedNotification which becomes the input of dispatch."

**Why it matters:** This is where integration bugs hide. Module A emits type X, module B accepts type Y, and someone assumes X and Y are the same thing. `@shape` declares them separately but `@flow` doesn't enforce the connection.

**Possible fix:** Allow typed arrows in @flow: `rank(PriorityQueue.state) -> RankedNotification -> dispatch(Dispatcher, notification)`. The structural validator could then check that RankedNotification is in PriorityQueue's `emits` AND Dispatcher's `accepts`.

### Gap 5: @future Guarantees Don't Map Explicitly to @shape
**Problem:** The S007 check (orphan guarantees) uses heuristic name matching — it searches for the guarantee name in the stringified @shape. This is fragile. The `ordering` guarantee was flagged even though PriorityQueue clearly handles ordering via its sorted set structure. The validator can't understand semantic relationships, only text matches.

**Possible fix:** Add explicit mapping syntax: `module PriorityQueue { serves: [ordering, delivery] }` or `guarantee ordering { served_by: PriorityQueue }`. The structural validator can then check bidirectional completeness — every guarantee has a server, every module serves at least one guarantee.

---

## Overall Assessment

The paradigm works. The backwards development direction is genuinely different from forward-progressive development — it's not just "write a spec first." The co-location of intent with architecture with logic creates a cognitive environment where drift is harder. The validator, even with just structural checks, caught a real gap.

The gaps are real but solvable. Gap 2 (the @impl cliff) and Gap 3 (circular validation) are the most important to address. Gap 4 (typed arrows) and Gap 5 (explicit guarantee mapping) are refinements that would significantly improve the structural validator's usefulness.

**Verdict:** Ready for a real end-to-end test. The system should be used to actually build something — write a .retro file, fill all 4 levels including @impl, emit to real files, and see if the result works. That's the true test of whether the paradigm produces better software, not just better specs.

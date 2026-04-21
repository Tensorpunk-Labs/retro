# Retro Roadmap

**Last updated:** 2026-04-10
**Status:** v1 complete, planning v2

---

## Completed (v1)

- [x] Language design — 4 levels (@future, @shape, @flow, @impl) + 3 annotations (@version, @delta, @history)
- [x] Parser — recursive descent, all levels + annotations
- [x] Structural validator — rules S002-S010
- [x] Semantic prompt generator — LLM validation prompts for level pairs
- [x] CLI — 6 commands (init, validate, status, emit, delta, versions)
- [x] End-to-end dogfood — markdown editor built backwards, all 4 guarantees verified in browser
- [x] Dogfood report with 5 identified gaps
- [x] Whitepaper draft
- [x] Pushed to GitLab, Relay project initialized

## Phase 2: Make It Real

### P1: Claude Code Skill
**Why first:** Makes Retro usable immediately by anyone with Claude Code. The skill implements the guided workflow: init → fill @future → validate → fill @shape → validate → ... → emit.

- [ ] Design skill as a superpowers plugin
- [ ] `retro` slash command that enters the retrograde workflow
- [ ] Agent guided to fill one level at a time, validate between each
- [ ] Multi-agent semantic validation (writer agent != checker agent)
- [ ] Stub the skill file with install instructions

### P2: Fix the 5 Dogfood Gaps
**Why second:** Improves the core before wider use. Gaps documented in `docs/dogfood-report-2026-04-09.md`.

- [ ] **Gap 5 — Explicit guarantee mapping:** Add `serves: [guarantee_name]` syntax to @shape modules. Update S007 to check explicit mappings instead of heuristic name matching.
- [ ] **Gap 4 — Typed arrows in @flow:** Allow `step(args) -> TypeName -> step(args)` syntax. Structural validator checks type against emits/accepts.
- [ ] **Gap 1 — @flow granularity guidance:** Update spec to define @flow as "inter-module choreography" — what triggers what and what data crosses module boundaries.
- [ ] **Gap 3 — Circular self-validation:** Implement adversarial semantic prompt framing ("find at least one weakness"). Document multi-agent validation as recommended practice.
- [ ] **Gap 2 — @flow→@impl cliff:** Research options: intermediate @sketch level, internal @impl structure, or accept the cliff with skip-level validation as safety net.

### P3: Multi-File @impl Support
**Why third:** Required before Retro works on real multi-file projects.

- [ ] Design syntax for multi-file @impl: `@impl(target: typescript) { file "src/index.ts" { ... } file "src/utils.ts" { ... } }`
- [ ] Update parser to handle file blocks within @impl
- [ ] Update `retro emit` to create directory structure from file blocks
- [ ] Source-map-style comments linking emitted code back to .retro source

### P4: More End-to-End Examples
**Why fourth:** Validates at different scales, provides content for whitepaper and website.

- [ ] CLI tool (Node.js) — tests non-browser target, multi-file emit
- [ ] Multi-file web app (React or similar) — tests real project scale
- [ ] Python script/service — tests language-agnostic claim
- [ ] Each example: write .retro, fill all levels, emit, verify it runs

### P5: Polished Whitepaper
**Why last:** Incorporates everything learned from P1-P4.

- [ ] Add dogfood results section (markdown editor, gap analysis)
- [ ] Add real-world examples from P4
- [ ] Formalize the paradigm properties with evidence
- [ ] Comparison table vs existing approaches (with data, not just theory)
- [ ] PDF generation for sharing

---

## Future Ideas (Not Planned Yet)

- VS Code / editor syntax highlighting (.retro files)
- Relay integration — .retro files as structured context packages
- `retro diff` command — semantic comparison between levels
- Cross-system dependencies (two .retro programs sharing modules)
- Property-based test generation from @future constraints
- Web dashboard for .retro program health across a project

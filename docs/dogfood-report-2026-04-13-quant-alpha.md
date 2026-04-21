# Dogfood Report: QuantAlpha — 5 Iterations Through Retro Kill Criteria

**Date:** 2026-04-13
**System tested:** QuantAlpha (experiments/quant-probing) — market prediction via VAE latent space
**Iterations:** 5 (v1-v5), all KILLed
**Tester:** the developer + Claude Opus 4.6
**Retro spec:** `experiments/quant-probing/quant-alpha.retro`

---

## What Was Built

A quant trading experiment that ports the AudioTool decoder probing methodology to financial data. Train a Conv1d VAE on S&P 500 OHLCV, encode market windows into a 32-dimensional latent space, and try to extract forward-return predictions.

## The 5-Iteration Arc

| Version | Architecture | Kill Criterion That Caught It | Lesson |
|---------|-------------|-------------------------------|--------|
| v1 | Shallow Conv1d VAE | `reconstruction_fidelity` (MSE 0.128) | VAE too shallow to learn anything |
| v2 | Deep ResNet VAE + decoder probing | `alpha_significance` (p=1.0) | Decoder probing finds what changes output, not what predicts returns |
| v3 | Label-aware correlation probing | `probing_consistency` (0.36 < 0.4) + `alpha_significance` (p=1.0) | Weak signal exists but is non-stationary |
| v4 | Attractor landscape + velocity tracking | `landscape_stability` (r=-0.047) + all others | Terrain is less stable than directions. The "valleys" move. |
| v5 | Pure KNN lookback sweep (30-360 windows) | `knn_predictiveness` (p=1.0 all lookbacks) | **No predictive structure at any timescale** |

## What Retro Did Well

### 1. Kill Criteria as Scientific Instruments
Each `@future` guarantee acted as a hypothesis test. The guarantees didn't just validate code — they validated the *scientific claim* behind each iteration. When v2's `alpha_significance` KILLed, it told us the probe method was wrong, not the VAE. When v4's `landscape_stability` KILLed, it told us the architecture was wrong, not the probe. Each kill narrowed the space of possible explanations.

### 2. Preventing Architecture on Bad Foundations
v4 had 4 modules (AttractorLandscape, VelocityTracker, etc.) and a complex flow. The landscape stability kill at Phase 4 meant we didn't waste time optimizing velocity features or basin detection parameters. The guarantee hierarchy made it clear which level failed, preventing downstream tinkering.

### 3. The v5 Design Pattern: Terminal Experiments
When we stripped to one guarantee (`knn_predictiveness`) and one module (`LookbackSweep`), the Retro spec became maximally focused. This is a pattern worth codifying: when you've narrowed the question enough, the spec should have exactly ONE guarantee. If it kills, you're done.

### 4. @version Tracking Across Iterations
Using `@delta` annotations to track the evolution from v1-v5 preserved the reasoning chain. Each delta explained WHY the architecture changed, not just WHAT changed. Future readers can trace the full scientific argument.

### 5. Cross-Domain Transfer Test
This experiment proved that Retro works for research workflows, not just software engineering. The guarantees-as-hypotheses pattern is natural for iterative research where each experiment either passes or tells you what to try next.

## Issues Found

### Bug: Parser Hangs on Large @impl Blocks
The Retro CLI parser (parse, validate, viz, status) hangs indefinitely on .retro files with large embedded Python code blocks (~40KB+, ~1000+ lines). Small files parse fine. The viz dashboard never launched because of this. Likely cause: exponential backtracking in the code block grammar, or unbounded lookahead parsing Python-like content.

**Impact:** Could not use `retro validate` or `retro viz` during this session. Had to validate manually and emit files by hand.

**Severity:** High — this blocks the core workflow for any real project with substantial @impl.

### Gap: @impl Portability on Windows
Unicode characters (arrows, em-dashes) in Python docstrings inside @impl caused `conda run` to crash with `UnicodeEncodeError: 'charmap' codec can't encode character '\u2192'`. This is a Windows cp1252 issue, not a Retro issue per se, but `retro emit` should probably strip or escape non-ASCII in emitted files, or at least warn.

### Observation: @future Evolves Across Iterations
The spec was rewritten 3 times in one session (v3 guarantees, v4 guarantees, v5 guarantees). The Retro workflow says "validate between each level" but doesn't address wholesale level replacement during iteration. The `@delta` annotation captures what changed, but there's no structured way to track guarantee evolution across versions. Consider: `@version` blocks at the guarantee level, or a `@kill` annotation that records why a guarantee was retired.

---

## The Scientific Conclusion

**This Conv1d VAE latent space does not encode outcome-predictive structure for equities at any timescale.** The VAE learns to describe market patterns (shapes, regimes, correlations) but those patterns don't predict outcomes. This is because:

- Audio VAE latent spaces encode **fixed physical processes** (sound through a trained decoder). Perturbations have consistent, measurable effects.
- Market VAE latent spaces encode **game-theoretic processes** (player behavior adapts, alpha decays). The mapping from states to outcomes is non-stationary by nature.

The decoder probing methodology that works beautifully for audio (frequency-grounded orthogonal directions, 0.70-0.92 cross-signal consistency) fundamentally does not transfer to markets because the decoder-output relationship is physics-grounded in audio but game-theory-grounded in finance.

## Verdict on Retro

**Retro worked exactly as designed for iterative research.** The kill criteria prevented wasted effort, the guarantee hierarchy located failures precisely, and the paradigm naturally guided the research toward the definitive experiment (v5). The tooling issues (parser, Unicode) are fixable. The paradigm is sound for research workflows.

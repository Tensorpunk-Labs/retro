// packages/cli/src/viz/state.ts

import type { RetroProgram, ChainStep, ModuleDeclaration } from '@retro/parser';
import type { ValidationResult } from '@retro/validator';

export interface VizModuleState {
  name: string;
  serves: string[];
  accepts: string[];
  emits: string[];
  activeVersion: string | null;
}

export interface VizTransitionState {
  event: string;
  source: string;
  chain: Array<{ action: string; module: string; outputType: string | null }>;
}

export interface VizState {
  system: string;
  levels: {
    future: { filled: boolean; guarantees: string[]; behaviors: string[] };
    shape: { filled: boolean; modules: VizModuleState[] };
    flow: { filled: boolean; transitions: VizTransitionState[] };
    impl: { filled: boolean; targets: string[]; lineCount: number; files: string[] };
  };
  validation: {
    errors: number;
    warnings: number;
    results: Array<{ code: string; severity: string; message: string }>;
  };
  stage: number;
}

/**
 * Extract module references from chain step args using dot-notation pattern.
 * Matches "ModuleName.property" and returns the module name.
 */
function extractModuleRefs(args: string): string[] {
  const refs: string[] = [];
  const dotPattern = /([A-Z][a-zA-Z0-9]*)\./g;
  let match;
  while ((match = dotPattern.exec(args)) !== null) {
    refs.push(match[1]);
  }
  return [...new Set(refs)];
}

/**
 * Extract a string array property from a module's properties map.
 * Returns [] if the property doesn't exist or isn't an array.
 */
function getArrayProp(mod: ModuleDeclaration, key: string): string[] {
  const prop = mod.properties[key];
  if (prop && prop.kind === 'array') {
    return prop.items;
  }
  return [];
}

/**
 * Find the active version name for a module.
 * Returns the name of the first version with status === 'active', or null.
 */
function getActiveVersion(mod: ModuleDeclaration): string | null {
  const active = mod.versions.find(v => v.status === 'active');
  return active ? active.name : null;
}

/**
 * Extract module references from chain step args.
 * First tries dot-notation (Module.property), then matches bare capitalized
 * identifiers against known module names.
 */
function extractModuleRefsWithNames(args: string, moduleNames: Set<string>): string[] {
  // Try dot-notation first
  const dotRefs = extractModuleRefs(args);
  if (dotRefs.length > 0) return dotRefs;

  // Fall back to bare capitalized identifiers matched against known modules
  const words = args.split(/[,\s()]+/).filter(w => w.length > 0);
  const matched = words.filter(w => moduleNames.has(w));
  return [...new Set(matched)];
}

/**
 * Map a ChainStep to a viz-friendly object with action, module ref, and output type.
 */
function mapChainStep(step: ChainStep, moduleNames: Set<string>): { action: string; module: string; outputType: string | null } {
  const refs = extractModuleRefsWithNames(step.args, moduleNames);
  return {
    action: step.action,
    module: refs.length > 0 ? refs[0] : '',
    outputType: step.outputType ?? null,
  };
}

/**
 * Pure function: extract VizState from a parsed RetroProgram + validation results.
 */
export function extractVizState(program: RetroProgram, validationResults: ValidationResult[]): VizState {
  const sys = program.system;

  // --- @future ---
  const futureFilled = sys.future !== null;
  const guarantees = sys.future ? sys.future.guarantees.map(g => g.name) : [];
  const behaviors = sys.future ? sys.future.behaviors.map(b => b.name) : [];

  // --- @shape ---
  const shapeFilled = sys.shape !== null;
  const modules: VizModuleState[] = sys.shape
    ? sys.shape.modules.map(mod => ({
        name: mod.name,
        serves: getArrayProp(mod, 'serves'),
        accepts: getArrayProp(mod, 'accepts'),
        emits: getArrayProp(mod, 'emits'),
        activeVersion: getActiveVersion(mod),
      }))
    : [];

  // --- @flow ---
  const flowFilled = sys.flow !== null;
  const moduleNames = new Set(modules.map(m => m.name));
  const transitions: VizTransitionState[] = sys.flow
    ? sys.flow.transitions.map(t => ({
        event: t.event,
        source: t.source,
        chain: t.chain.map(s => mapChainStep(s, moduleNames)),
      }))
    : [];

  // --- @impl ---
  // Require meaningful content (10+ lines) to count as filled — stubs don't qualify
  const MIN_IMPL_LINES = 10;
  const targets = sys.impls.map(i => i.target);
  const files = sys.impls.flatMap(i => i.files.map(f => f.path));
  const lineCount = sys.impls.reduce((sum, i) => {
    const mainLines = i.code.trim() ? i.code.trim().split('\n').length : 0;
    const versionLines = i.versions.reduce((vs, v) => vs + (v.code.trim() ? v.code.trim().split('\n').length : 0), 0);
    const fileLines = i.files.reduce((fs, f) => fs + (f.code.trim() ? f.code.trim().split('\n').length : 0), 0);
    return sum + mainLines + versionLines + fileLines;
  }, 0);
  const implFilled = sys.impls.length > 0 && lineCount >= MIN_IMPL_LINES;

  // --- Stage calculation ---
  // Count filled levels: future=1, shape=2, flow=3, impl=4, none=0
  let stage = 0;
  if (futureFilled) stage = 1;
  if (futureFilled && shapeFilled) stage = 2;
  if (futureFilled && shapeFilled && flowFilled) stage = 3;
  if (futureFilled && shapeFilled && flowFilled && implFilled) stage = 4;

  // --- Validation ---
  const errors = validationResults.filter(r => r.severity === 'error').length;
  const warnings = validationResults.filter(r => r.severity === 'warning').length;
  const results = validationResults.map(r => ({
    code: r.code,
    severity: r.severity,
    message: r.message,
  }));

  return {
    system: sys.name,
    levels: {
      future: { filled: futureFilled, guarantees, behaviors },
      shape: { filled: shapeFilled, modules },
      flow: { filled: flowFilled, transitions },
      impl: { filled: implFilled, targets, lineCount, files },
    },
    validation: { errors, warnings, results },
    stage,
  };
}

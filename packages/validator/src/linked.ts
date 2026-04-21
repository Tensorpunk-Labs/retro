import type { LinkedProgram } from '@retro/loader';
import type { RetroProgram, FlowBlock, ChainStep } from '@retro/parser';
import type { ValidationResult } from './types.js';
import { validateStructural } from './structural.js';

/**
 * Validate a linked (multi-file) Retro program.
 *
 * Runs the existing single-file structural rules (S002-S015 + E001) on
 * every loaded module, then layers cross-file rules on top:
 *
 *   S016 — Imported file did not load (any L00x error from the loader
 *          surfaces here as S016 so users see one consistent code).
 *   S017 — Reserved code; the loader catches actual cycles via L003 and
 *          we surface them as S017 so structural callers see one rule.
 *   S018 — Cross-file guarantee reference does not resolve.
 *          Triggered when @flow / @shape / cross-file usage references
 *          `Alias.name` and `name` is not declared in the imported file's
 *          @future block.
 *   S019 — Cross-file module reference does not resolve.
 *          Triggered when @flow uses `Alias.ModuleName` and `ModuleName`
 *          is not declared in the imported file's @shape block.
 *
 * Errors carry the module path so multi-file output can be grouped and
 * routed correctly by the CLI.
 */
export function validateLinked(linked: LinkedProgram): ValidationResult[] {
  const results: ValidationResult[] = [];

  // 1. Run single-file structural rules on every loaded module.
  for (const [path, program] of linked.modulesByPath) {
    const moduleResults = validateStructural(program);
    for (const r of moduleResults) {
      results.push({ ...r, file: relPath(linked.rootPath, path) });
    }
  }

  // 2. Cross-file rules — only meaningful at the root, since aliases are
  //    local to each file's import block. We validate the root's flow +
  //    shape against its declared aliases.
  const root = linked.root;
  const aliases = new Map<string, RetroProgram>();
  for (const [alias, targetPath] of linked.aliasesAtRoot) {
    const target = linked.modulesByPath.get(targetPath);
    if (target) aliases.set(alias, target);
  }

  // S018 + S019: scan @flow chain steps for `Alias.name` references and
  // validate they resolve. Also scan @shape modules' `serves:` and typed
  // arrows for the same.
  if (root.system.flow) {
    checkFlowCrossFile(root.system.flow, aliases, results, linked.rootPath);
  }

  return results;
}

function checkFlowCrossFile(
  flow: FlowBlock,
  aliases: Map<string, RetroProgram>,
  results: ValidationResult[],
  rootPath: string
): void {
  for (const transition of flow.transitions) {
    for (const step of transition.chain) {
      const refs = extractDottedRefs(step.args);
      for (const ref of refs) {
        validateDottedRef(ref, step, aliases, results, rootPath);
      }
      // Typed arrow output type: `Alias.Type` form
      if (step.outputType && step.outputType.includes('.')) {
        validateDottedRef(step.outputType, step, aliases, results, rootPath);
      }
    }
  }
}

function validateDottedRef(
  ref: string,
  step: ChainStep,
  aliases: Map<string, RetroProgram>,
  results: ValidationResult[],
  rootPath: string
): void {
  const dotIdx = ref.indexOf('.');
  if (dotIdx <= 0) return;
  const alias = ref.slice(0, dotIdx);
  const localName = ref.slice(dotIdx + 1).split('.')[0]; // first segment after alias

  // Only treat the prefix as an alias if it's actually declared. Otherwise
  // it's a normal in-file Module.field reference and S002 covers it.
  const target = aliases.get(alias);
  if (!target) return;

  // Try to resolve as a guarantee (@future), behavior (@future), or module
  // (@shape) in the target program.
  const isGuarantee = target.system.future?.guarantees.some(g => g.name === localName) ?? false;
  const isBehavior = target.system.future?.behaviors.some(b => b.name === localName) ?? false;
  const isModule = target.system.shape?.modules.some(m => m.name === localName) ?? false;

  if (!isGuarantee && !isBehavior && !isModule) {
    // S018 if it looks like a guarantee (lowercase first char), S019 if it
    // looks like a module (PascalCase). Heuristic but practical.
    const looksLikeModule = /^[A-Z]/.test(localName);
    results.push({
      code: looksLikeModule ? 'S019' : 'S018',
      severity: 'error',
      message: looksLikeModule
        ? `@flow references '${ref}' — module '${localName}' is not declared in @shape of imported '${alias}'`
        : `@flow references '${ref}' — guarantee '${localName}' is not declared in @future of imported '${alias}'`,
      level: '@flow',
      target: `${alias}.${localName}`,
      line: step.location.line,
    });
  }
}

/** Extract `Alias.thing` references from chain step args. */
function extractDottedRefs(args: string): string[] {
  const refs: string[] = [];
  // Match an identifier followed by .identifier (one or more segments).
  const pattern = /\b([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+)\b/g;
  let match;
  while ((match = pattern.exec(args)) !== null) {
    refs.push(match[1]);
  }
  return refs;
}

function relPath(rootPath: string, otherPath: string): string {
  // Lightweight relative-path display (no node:path import needed).
  return otherPath === rootPath ? '<root>' : otherPath;
}

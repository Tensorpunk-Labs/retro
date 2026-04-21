import { readFileSync } from 'node:fs';
import { resolve, dirname, isAbsolute } from 'node:path';
import { parse } from '@retro/parser';
import type { RetroProgram } from '@retro/parser';
import type { LinkedProgram, LoadError, LoadResult } from './types.js';

/**
 * Load a root .retro file and resolve its complete import graph.
 *
 * Path resolution: import paths are resolved RELATIVE TO THE FILE THAT
 * CONTAINS THE @import (not the root). This matches every other
 * file-import system (Node, Python, Rust) and makes refactoring
 * subdirectories painless.
 *
 * Cycle detection: a depth-first walk maintains a "currently visiting"
 * set; if an import path is already in that set we report L003 with the
 * cycle chain. We do NOT re-load already-loaded files (they appear in
 * `modulesByPath`); a diamond import (A imports B and C, both import D)
 * loads D once.
 */
export function loadProgram(rootPath: string): LoadResult {
  const absRoot = isAbsolute(rootPath) ? rootPath : resolve(rootPath);
  const errors: LoadError[] = [];
  const modulesByPath = new Map<string, RetroProgram>();
  const visiting = new Set<string>();

  function loadOne(absPath: string, importChain: string[]): RetroProgram | null {
    // Cycle check FIRST — a re-visit of a file currently in flight is a
    // cycle. The cache check (modulesByPath.has) below is only safe for
    // files whose load completed and were popped from `visiting`.
    if (visiting.has(absPath)) {
      errors.push({
        code: 'L003',
        message: `Circular import detected: ${[...importChain, absPath].join(' -> ')}`,
        path: absPath,
        cycle: [...importChain, absPath],
      });
      return null;
    }

    if (modulesByPath.has(absPath)) return modulesByPath.get(absPath)!;

    let source: string;
    try {
      source = readFileSync(absPath, 'utf8');
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      errors.push({
        code: 'L001',
        message: `Cannot read .retro file: ${absPath} (${reason})`,
        path: absPath,
      });
      return null;
    }

    const parseResult = parse(source);
    if (!parseResult.ok) {
      errors.push({
        code: 'L002',
        message: `Parse errors in ${absPath}`,
        path: absPath,
        parseErrors: parseResult.errors,
      });
      return null;
    }

    const program = parseResult.program;
    visiting.add(absPath);
    modulesByPath.set(absPath, program);

    // Check duplicate aliases in this file's import block.
    const localAliases = new Set<string>();
    for (const imp of program.system.imports) {
      if (localAliases.has(imp.alias)) {
        errors.push({
          code: 'L004',
          message: `Duplicate import alias '${imp.alias}' in ${absPath}`,
          path: absPath,
        });
        // Don't return; continue to surface other issues.
      }
      localAliases.add(imp.alias);

      // L005: alias must be a valid identifier (parser already enforces
      // identifier shape, but guard against anything that could collide
      // with namespace-resolution conventions later).
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(imp.alias)) {
        errors.push({
          code: 'L005',
          message: `Invalid import alias '${imp.alias}' in ${absPath} — must be an identifier`,
          path: absPath,
        });
      }
    }

    // Recurse into imports (depth-first).
    for (const imp of program.system.imports) {
      const importedAbs = resolve(dirname(absPath), imp.path);
      loadOne(importedAbs, [...importChain, absPath]);
    }

    visiting.delete(absPath);
    return program;
  }

  const root = loadOne(absRoot, []);

  if (errors.length > 0 || !root) {
    return { ok: false, errors };
  }

  // Build root-level alias map.
  const aliasesAtRoot = new Map<string, string>();
  for (const imp of root.system.imports) {
    aliasesAtRoot.set(imp.alias, resolve(dirname(absRoot), imp.path));
  }

  const program: LinkedProgram = {
    type: 'LinkedProgram',
    rootPath: absRoot,
    root,
    modulesByPath,
    aliasesAtRoot,
  };

  return { ok: true, program };
}

/**
 * Walk a LinkedProgram and yield every module's (path, program) pair.
 * Order is the order modules were first discovered (root first, then DFS).
 */
export function* walkModules(linked: LinkedProgram): Generator<[string, RetroProgram]> {
  for (const entry of linked.modulesByPath.entries()) {
    yield entry;
  }
}

/**
 * Resolve a dotted reference like "Auth.user_verifiable_offline_n_days"
 * against a linked program. Returns the absolute path of the file that
 * declares the referenced thing, or null if the alias doesn't resolve.
 *
 * Only the first segment is treated as an alias; the rest is the local
 * name within that module. This matches the v0.3 spec: one-level
 * namespacing, no nested dotted aliases.
 */
export function resolveAlias(
  ref: string,
  linked: LinkedProgram
): { alias: string; localName: string; targetPath: string } | null {
  const dotIdx = ref.indexOf('.');
  if (dotIdx <= 0) return null;
  const alias = ref.slice(0, dotIdx);
  const localName = ref.slice(dotIdx + 1);
  const targetPath = linked.aliasesAtRoot.get(alias);
  if (!targetPath) return null;
  return { alias, localName, targetPath };
}

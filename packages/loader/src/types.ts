import type { RetroProgram, ParseError } from '@retro/parser';

/**
 * A LinkedProgram is the result of loading a root .retro file plus every
 * .retro it (transitively) imports. It captures the full namespace graph
 * needed for cross-file validation, status, emit, and visualization.
 */
export interface LinkedProgram {
  type: 'LinkedProgram';
  /** Absolute path of the root file. */
  rootPath: string;
  /** The root program (entry point). */
  root: RetroProgram;
  /**
   * All loaded modules keyed by absolute path. Includes the root.
   * The order is import-discovery order (root first, then DFS over imports).
   */
  modulesByPath: Map<string, RetroProgram>;
  /**
   * Resolved alias map relative to the root: e.g. `Auth` -> absolute path
   * of `./auth.retro`. Aliases are local to the root's import block;
   * imports inside transitively-loaded modules have their own local
   * aliases stored on each module's SystemDeclaration.imports[].
   */
  aliasesAtRoot: Map<string, string>;
}

/** A single loader error, carrying enough context to format cleanly. */
export interface LoadError {
  code: 'L001' | 'L002' | 'L003' | 'L004' | 'L005';
  message: string;
  /** Path of the file that triggered the error (absolute when known). */
  path?: string;
  /** For parse errors propagated up from @retro/parser. */
  parseErrors?: ParseError[];
  /** For cycle detection: the chain of files that closed the cycle. */
  cycle?: string[];
}

export type LoadResult =
  | { ok: true; program: LinkedProgram }
  | { ok: false; errors: LoadError[] };

// Error codes:
//   L001 — file not found / unreadable
//   L002 — parse error inside an imported file
//   L003 — circular import detected
//   L004 — duplicate alias in the same import block
//   L005 — alias collides with a reserved name (e.g. starts with @)

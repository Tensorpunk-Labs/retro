import type { RetroProgram, ModuleDeclaration, FlowBlock, ImplBlock } from '@retro/parser';
import type { ValidationResult } from './types.js';

export function validateStructural(program: RetroProgram): ValidationResult[] {
  const results: ValidationResult[] = [];
  const sys = program.system;

  // S014: If @header is present, summary: must be a non-empty string.
  if (sys.header) {
    const summary = sys.header.properties['summary'];
    if (!summary || summary.kind !== 'string' || summary.value.trim() === '') {
      results.push({
        code: 'S014',
        severity: 'error',
        message: '@header block requires a non-empty `summary: "..."` string',
        level: '@header',
        line: sys.header.location.line,
      });
    }
  }

  // S015: @extension must declare both a name (string) and version (string).
  // Parser already enforces the grammar; this guards programmatic construction.
  for (const ext of sys.extensions) {
    if (!ext.name || ext.name.trim() === '') {
      results.push({
        code: 'S015',
        severity: 'error',
        message: '@extension declaration missing name',
        level: '@extension',
        line: ext.location.line,
      });
    }
    if (!ext.version || ext.version.trim() === '') {
      results.push({
        code: 'S015',
        severity: 'error',
        message: `@extension "${ext.name}" missing version`,
        level: '@extension',
        target: ext.name,
        line: ext.location.line,
      });
    }
  }

  // Tier-1: surface detected unknown blocks as INFO so agents / CLI can
  // list them without erroring. Validator stays neutral on domain vocab.
  for (const unk of sys.unknown) {
    results.push({
      code: 'E001',
      severity: 'info',
      message: `Detected extension block @${unk.name} (Tier-1 passthrough)`,
      level: '@' + unk.name,
      target: unk.name,
      line: unk.location.line,
    });
  }

  // S010: Levels must be contiguous from top
  if (sys.flow && !sys.shape) {
    results.push({
      code: 'S010',
      severity: 'error',
      message: '@flow present without @shape — levels must be contiguous from top',
      level: '@flow',
    });
  }
  if (sys.shape && !sys.future) {
    results.push({
      code: 'S010',
      severity: 'error',
      message: '@shape present without @future — levels must be contiguous from top',
      level: '@shape',
    });
  }

  // S004: Every @version block has exactly one active
  if (sys.shape) {
    for (const mod of sys.shape.modules) {
      checkVersionRules(mod, results);
    }
  }

  // S004 for @impl versions
  for (const impl of sys.impls) {
    if (impl.versions.length > 0) {
      const activeCount = impl.versions.filter(v => v.status === 'active').length;
      if (activeCount === 0) {
        results.push({
          code: 'S004',
          severity: 'error',
          message: `@impl(target: ${impl.target}) has 0 active versions (need exactly 1)`,
          level: '@impl',
          target: impl.target,
          line: impl.location.line,
        });
      } else if (activeCount > 1) {
        results.push({
          code: 'S004',
          severity: 'error',
          message: `@impl(target: ${impl.target}) has ${activeCount} active versions (need exactly 1)`,
          level: '@impl',
          target: impl.target,
          line: impl.location.line,
        });
      }
    }
  }

  // S005: Dormant @version must have a reason
  if (sys.shape) {
    for (const mod of sys.shape.modules) {
      for (const ver of mod.versions) {
        if (ver.status === 'dormant' && !ver.reason) {
          results.push({
            code: 'S005',
            severity: 'error',
            message: `@version("${ver.name}", dormant) in module ${mod.name} — missing required reason`,
            level: '@shape',
            target: `${mod.name}:${ver.name}`,
            line: ver.location.line,
          });
        }
      }
    }
  }
  for (const impl of sys.impls) {
    for (const ver of impl.versions) {
      if (ver.status === 'dormant' && !ver.reason) {
        results.push({
          code: 'S005',
          severity: 'error',
          message: `@version("${ver.name}", dormant) in @impl(${impl.target}) — missing required reason`,
          level: '@impl',
          target: ver.name,
          line: ver.location.line,
        });
      }
    }
  }

  // S006: @impl must declare a target language
  for (const impl of sys.impls) {
    if (!impl.target || impl.target.trim() === '') {
      results.push({
        code: 'S006',
        severity: 'error',
        message: '@impl block missing target language declaration',
        level: '@impl',
        line: impl.location.line,
      });
    }
  }

  // S002: Every @flow transition must reference modules declared in @shape.
  // Cross-file references (Alias.Thing where Alias is a declared @import)
  // are NOT this rule's concern — they're checked by validateLinked's
  // S018/S019 with full visibility into the imported file's surface.
  if (sys.flow && sys.shape) {
    const importAliases = new Set(sys.imports.map(i => i.alias));
    checkFlowReferences(sys.flow, sys.shape.modules, importAliases, results);
  }

  // S003: @flow events must match accepts/emits from @shape modules
  if (sys.flow && sys.shape) {
    checkFlowEventTypes(sys.flow, sys.shape.modules, results);
  }

  // S007: No orphan declarations at @future (warning)
  if (sys.future && sys.shape) {
    checkOrphanGuarantees(sys, results);
  }

  // S009: No nested @version blocks
  // (This is enforced by the parser — @version inside @version is a parse error)

  // S012: Typed arrows in @flow must match emits/accepts
  if (sys.flow && sys.shape) {
    checkTypedArrows(sys.flow, sys.shape.modules, results);
  }

  // S013: No duplicate file paths within @impl
  for (const impl of sys.impls) {
    if (impl.files.length > 0) {
      const paths = new Set<string>();
      for (const file of impl.files) {
        if (paths.has(file.path)) {
          results.push({
            code: 'S013',
            severity: 'error',
            message: `@impl(${impl.target}): duplicate file path '${file.path}'`,
            level: '@impl',
            target: file.path,
            line: file.location.line,
          });
        }
        paths.add(file.path);
      }
    }
  }

  return results;
}

function checkVersionRules(mod: ModuleDeclaration, results: ValidationResult[]): void {
  if (mod.versions.length === 0) return;

  const activeCount = mod.versions.filter(v => v.status === 'active').length;

  if (activeCount === 0) {
    results.push({
      code: 'S004',
      severity: 'error',
      message: `@shape:${mod.name} has 0 active versions (need exactly 1)`,
      level: '@shape',
      target: mod.name,
      line: mod.location.line,
    });
  } else if (activeCount > 1) {
    results.push({
      code: 'S004',
      severity: 'error',
      message: `@shape:${mod.name} has ${activeCount} active versions (need exactly 1)`,
      level: '@shape',
      target: mod.name,
      line: mod.location.line,
    });
  }
}

function checkFlowReferences(
  flow: FlowBlock,
  modules: ModuleDeclaration[],
  importAliases: Set<string>,
  results: ValidationResult[]
): void {
  const moduleNames = new Set(modules.map(m => m.name));

  for (const transition of flow.transitions) {
    for (const step of transition.chain) {
      const refs = extractModuleRefs(step.args);
      for (const ref of refs) {
        // Skip references whose prefix is a declared @import alias —
        // validateLinked owns those (S018/S019).
        if (importAliases.has(ref)) continue;
        if (!moduleNames.has(ref)) {
          results.push({
            code: 'S002',
            severity: 'error',
            message: `@flow references module '${ref}' not declared in @shape`,
            level: '@flow',
            target: `${transition.event}:${step.action}`,
            line: step.location.line,
          });
        }
      }
    }
  }
}

function checkFlowEventTypes(flow: FlowBlock, modules: ModuleDeclaration[], results: ValidationResult[]): void {
  // Build a set of all accepted event types across all modules
  const acceptedEvents = new Set<string>();
  for (const mod of modules) {
    const accepts = mod.properties['accepts'];
    if (accepts && accepts.kind === 'array') {
      for (const item of accepts.items) {
        acceptedEvents.add(item);
      }
    }
    // Also check active versions
    for (const ver of mod.versions) {
      if (ver.status !== 'active') continue;
      const vAccepts = ver.properties['accepts'];
      if (vAccepts && vAccepts.kind === 'array') {
        for (const item of vAccepts.items) {
          acceptedEvents.add(item);
        }
      }
    }
  }

  if (acceptedEvents.size === 0) return; // No accepts declared — skip check

  for (const transition of flow.transitions) {
    if (!acceptedEvents.has(transition.event)) {
      results.push({
        code: 'S003',
        severity: 'error',
        message: `@flow event '${transition.event}' is not accepted by any @shape module`,
        level: '@flow',
        target: transition.event,
        line: transition.location.line,
      });
    }
  }
}

function checkOrphanGuarantees(
  sys: RetroProgram['system'],
  results: ValidationResult[]
): void {
  if (!sys.future || !sys.shape) return;

  // Check if ANY module uses explicit serves: mapping
  const allServed = new Set<string>();
  let hasExplicitServes = false;

  for (const mod of sys.shape.modules) {
    const servesProp = mod.properties['serves'];
    if (servesProp && servesProp.kind === 'array') {
      hasExplicitServes = true;
      for (const name of servesProp.items) {
        allServed.add(name);
      }
    }
  }

  const guaranteeNames = new Set(sys.future.guarantees.map(g => g.name));

  if (hasExplicitServes) {
    // S011: Every name in serves: must match an existing guarantee
    for (const mod of sys.shape.modules) {
      const servesProp = mod.properties['serves'];
      if (servesProp && servesProp.kind === 'array') {
        for (const name of servesProp.items) {
          if (!guaranteeNames.has(name)) {
            results.push({
              code: 'S011',
              severity: 'error',
              message: `@shape:${mod.name} serves unknown guarantee '${name}' — not declared in @future`,
              level: '@shape',
              target: `${mod.name}:${name}`,
              line: mod.location.line,
            });
          }
        }
      }
    }

    // S007: Every guarantee must appear in at least one module's serves:
    for (const guarantee of sys.future.guarantees) {
      if (!allServed.has(guarantee.name)) {
        results.push({
          code: 'S007',
          severity: 'warning',
          message: `@future:${guarantee.name} — no @shape module declares serves: [${guarantee.name}]`,
          level: '@future',
          target: guarantee.name,
          line: guarantee.location.line,
        });
      }
    }
  } else {
    // Fallback: heuristic name matching (backward compat)
    const shapeText = JSON.stringify(sys.shape);

    for (const guarantee of sys.future.guarantees) {
      if (!shapeText.toLowerCase().includes(guarantee.name.toLowerCase())) {
        results.push({
          code: 'S007',
          severity: 'warning',
          message: `@future:${guarantee.name} — no @shape module explicitly maps to this guarantee`,
          level: '@future',
          target: guarantee.name,
          line: guarantee.location.line,
        });
      }
    }
  }
}

function extractModuleRefsFromArgs(args: string, knownModules: Set<string>): string[] {
  // First try dot-notation refs (Module.property) — the primary pattern
  const dotRefs = extractModuleRefs(args);
  if (dotRefs.length > 0) return dotRefs;

  // Fallback: find bare capitalized identifiers that match known module names
  const barePattern = /\b([A-Z][a-zA-Z0-9]*)\b/g;
  const found: string[] = [];
  let match;
  while ((match = barePattern.exec(args)) !== null) {
    if (knownModules.has(match[1])) {
      found.push(match[1]);
    }
  }
  return [...new Set(found)];
}

function checkTypedArrows(
  flow: FlowBlock,
  modules: ModuleDeclaration[],
  results: ValidationResult[]
): void {
  // Build module -> emits/accepts maps
  const moduleEmits = new Map<string, Set<string>>();
  const moduleAccepts = new Map<string, Set<string>>();
  const moduleNames = new Set(modules.map(m => m.name));

  for (const mod of modules) {
    const emits = mod.properties['emits'];
    if (emits && emits.kind === 'array') {
      moduleEmits.set(mod.name, new Set(emits.items));
    }
    const accepts = mod.properties['accepts'];
    if (accepts && accepts.kind === 'array') {
      moduleAccepts.set(mod.name, new Set(accepts.items));
    }
    // Check active versions too
    for (const ver of mod.versions) {
      if (ver.status !== 'active') continue;
      const vEmits = ver.properties['emits'];
      if (vEmits && vEmits.kind === 'array') {
        moduleEmits.set(mod.name, new Set(vEmits.items));
      }
      const vAccepts = ver.properties['accepts'];
      if (vAccepts && vAccepts.kind === 'array') {
        moduleAccepts.set(mod.name, new Set(vAccepts.items));
      }
    }
  }

  for (const transition of flow.transitions) {
    for (let i = 0; i < transition.chain.length; i++) {
      const step = transition.chain[i];
      if (!step.outputType) continue;

      const typeName = step.outputType;

      // Find which module this step references (from args)
      const upstreamRefs = extractModuleRefsFromArgs(step.args, moduleNames);

      // Check upstream module emits this type
      for (const ref of upstreamRefs) {
        const emits = moduleEmits.get(ref);
        if (emits && !emits.has(typeName)) {
          results.push({
            code: 'S012',
            severity: 'warning',
            message: `Typed arrow '${typeName}' after ${step.action}() — module '${ref}' does not emit '${typeName}'`,
            level: '@flow',
            target: `${transition.event}:${step.action}`,
            line: step.location.line,
          });
        }
      }

      // Check downstream module accepts this type
      const nextStep = transition.chain[i + 1];
      if (nextStep) {
        const downstreamRefs = extractModuleRefsFromArgs(nextStep.args, moduleNames);
        for (const ref of downstreamRefs) {
          const accepts = moduleAccepts.get(ref);
          if (accepts && !accepts.has(typeName)) {
            results.push({
              code: 'S012',
              severity: 'warning',
              message: `Typed arrow '${typeName}' before ${nextStep.action}() — module '${ref}' does not accept '${typeName}'`,
              level: '@flow',
              target: `${transition.event}:${nextStep.action}`,
              line: nextStep.location.line,
            });
          }
        }
      }
    }
  }
}

export function extractModuleRefs(args: string): string[] {
  // Extract "Module.property" patterns and return module names
  const refs: string[] = [];
  const dotPattern = /([A-Z][a-zA-Z0-9]*)\./g;
  let match;
  while ((match = dotPattern.exec(args)) !== null) {
    refs.push(match[1]);
  }
  return [...new Set(refs)];
}

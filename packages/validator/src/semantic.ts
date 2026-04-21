import type { RetroProgram, FutureBlock, HeaderBlock, ShapeBlock, FlowBlock, ImplBlock, PropertyValue } from '@retro/parser';
import type { SemanticCheckPair } from './types.js';

export function generateSemanticPrompts(program: RetroProgram): SemanticCheckPair[] {
  const pairs: SemanticCheckPair[] = [];
  const sys = program.system;
  const headerPreamble = sys.header ? serializeHeader(sys.header) + '\n\n' : '';

  // @future -> @shape
  if (sys.future && sys.shape) {
    pairs.push(buildPair('@future', '@shape', headerPreamble + serializeFuture(sys.future), serializeShape(sys.shape)));
  }

  // @shape -> @flow
  if (sys.shape && sys.flow) {
    pairs.push(buildPair('@shape', '@flow', headerPreamble + serializeShape(sys.shape), serializeFlow(sys.flow)));
  }

  // @flow -> @impl (for each impl)
  if (sys.flow) {
    for (const impl of sys.impls) {
      pairs.push(buildPair('@flow', `@impl(${impl.target})`, headerPreamble + serializeFlow(sys.flow), serializeImpl(impl)));
    }
  }

  // Skip-level: @future -> @impl (the ultimate check)
  if (sys.future) {
    for (const impl of sys.impls) {
      pairs.push(buildPair('@future', `@impl(${impl.target})`, headerPreamble + serializeFuture(sys.future), serializeImpl(impl)));
    }
  }

  return pairs;
}

function serializeHeader(block: HeaderBlock): string {
  const lines: string[] = ['@header {'];
  for (const [key, val] of Object.entries(block.properties)) {
    lines.push(`  ${key}: ${formatPropValue(val)}`);
  }
  lines.push('}');
  return lines.join('\n');
}

function buildPair(
  upperLevel: string,
  lowerLevel: string,
  upperContent: string,
  lowerContent: string
): SemanticCheckPair {
  const prompt = `You are a critical reviewer. Your job is to find weaknesses.

Given this ${upperLevel} declaration:
${upperContent}

And this ${lowerLevel} that claims to implement it:
${lowerContent}

Analyze how ${lowerLevel} implements the constraints declared in ${upperLevel}.
For EACH guarantee or constraint, do one of:
  (a) Identify a specific gap, weakness, or potential violation, OR
  (b) Explain concretely why the guarantee IS satisfied — cite the specific
      module, property, or mechanism. Do not simply say "it looks correct."

Err on the side of finding problems. A false positive (flagging something
that is actually fine) is much less costly than a false negative (missing
a real gap).

Respond with exactly one of:
- PASS — Every constraint is satisfied, with specific evidence cited for each.
- WARN (reason) — Constraints are met but with fragile or questionable aspects.
- FAIL (reason) — One or more constraints are violated.`;

  return { upperLevel, lowerLevel, upperContent, lowerContent, prompt };
}

function serializeFuture(block: FutureBlock): string {
  const lines: string[] = ['@future {'];
  for (const g of block.guarantees) {
    lines.push(`  guarantee ${g.name} {`);
    for (const [key, val] of Object.entries(g.properties)) {
      lines.push(`    ${key}: ${formatPropValue(val)}`);
    }
    lines.push('  }');
  }
  for (const b of block.behaviors) {
    lines.push(`  behavior ${b.name} {`);
    for (const [key, val] of Object.entries(b.properties)) {
      lines.push(`    ${key}: ${formatPropValue(val)}`);
    }
    lines.push('  }');
  }
  lines.push('}');
  return lines.join('\n');
}

function serializeShape(block: ShapeBlock): string {
  const lines: string[] = ['@shape {'];
  for (const mod of block.modules) {
    lines.push(`  module ${mod.name} {`);
    for (const [key, val] of Object.entries(mod.properties)) {
      lines.push(`    ${key}: ${formatPropValue(val)}`);
    }
    for (const ver of mod.versions) {
      if (ver.status === 'active') {
        lines.push(`    @version("${ver.name}", active) {`);
        for (const [key, val] of Object.entries(ver.properties)) {
          lines.push(`      ${key}: ${formatPropValue(val)}`);
        }
        lines.push('    }');
      }
    }
    lines.push('  }');
  }
  lines.push('}');
  return lines.join('\n');
}

function serializeFlow(block: FlowBlock): string {
  const lines: string[] = ['@flow {'];
  for (const t of block.transitions) {
    lines.push(`  on ${t.event} from ${t.source} {`);
    const parts: string[] = [];
    for (const s of t.chain) {
      parts.push(`${s.action}(${s.args})`);
      if (s.outputType) {
        parts.push(s.outputType);
      }
    }
    const chainStr = parts.join(' -> ');
    lines.push(`    ${chainStr}`);
    lines.push('  }');
  }
  lines.push('}');
  return lines.join('\n');
}

function serializeImpl(block: ImplBlock): string {
  if (block.versions.length > 0) {
    const active = block.versions.find(v => v.status === 'active');
    if (active) {
      return `@impl(target: ${block.target}) {\n  @version("${active.name}", active) {\n${active.code}\n  }\n}`;
    }
  }
  return `@impl(target: ${block.target}) {\n${block.code}\n}`;
}

function formatPropValue(val: PropertyValue): string {
  if (val.kind === 'string') return `"${val.value}"`;
  if (val.kind === 'array') return `[${val.items.join(', ')}]`;
  return val.value;
}

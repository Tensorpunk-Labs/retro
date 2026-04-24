import { Command } from 'commander';
import { readFileSync } from 'node:fs';
import chalk from 'chalk';
import { parse } from '@retro/parser';
import type {
  RetroProgram,
  SystemDeclaration,
  HeaderBlock,
  ExtensionDeclaration,
  ImportDeclaration,
  UnknownBlock,
  FutureBlock,
  Guarantee,
  Behavior,
  ShapeBlock,
  ModuleDeclaration,
  VersionBlock,
  FlowBlock,
  Transition,
  ChainStep,
  ImplBlock,
  ImplVersionBlock,
  ImplFileBlock,
  Annotation,
  PropertyValue,
  Location,
} from '@retro/parser';

// ── Serializers ──────────────────────────────────────────────────────────
// This command takes the parser's in-memory AST and turns it into a stable
// JSON shape that downstream tooling (a downstream extension consumer and others) can consume.
// It deliberately does NOT re-parse; it only serializes what the existing
// parser produced. The one exception is UnknownBlock: the parser captures
// the body verbatim as a raw string, so to expose structured key/value
// content for @primordial, @voice, @cross_ref, etc. we run parse() a second
// time with the body wrapped in a synthetic @header block (which accepts
// arbitrary properties). No parser changes needed.

interface AstOutput {
  system_name: string;
  location: Location;
  header: SerializedHeader | null;
  extensions: SerializedExtension[];
  imports: SerializedImport[];
  future: {
    location: Location;
    guarantees: SerializedGuarantee[];
    behaviors: SerializedBehavior[];
  } | null;
  shape: {
    location: Location;
    modules: SerializedModule[];
  } | null;
  flow: {
    location: Location;
    transitions: SerializedTransition[];
  } | null;
  impl: SerializedImpl[];
  extension_blocks: Record<string, SerializedUnknownBlock>;
}

interface SerializedHeader {
  location: Location;
  properties: Record<string, unknown>;
  annotations: SerializedAnnotation[];
}

interface SerializedExtension {
  location: Location;
  name: string;
  version: string;
  properties: Record<string, unknown>;
  schema: Record<string, unknown>;
}

interface SerializedImport {
  location: Location;
  path: string;
  alias: string;
}

interface SerializedGuarantee {
  location: Location;
  name: string;
  description: string | null;
  constraints: Record<string, unknown>;
  properties: Record<string, unknown>;
  annotations: SerializedAnnotation[];
}

interface SerializedBehavior {
  location: Location;
  name: string;
  properties: Record<string, unknown>;
  annotations: SerializedAnnotation[];
}

interface SerializedModule {
  location: Location;
  name: string;
  serves: string[];
  op: string | null;
  kept_from: string | null;
  properties: Record<string, unknown>;
  versions: SerializedVersion[];
  annotations: SerializedAnnotation[];
}

interface SerializedVersion {
  location: Location;
  name: string;
  status: 'active' | 'dormant';
  reason: string | null;
  properties: Record<string, unknown>;
}

interface SerializedTransition {
  location: Location;
  on_event: string;
  from_actor: string;
  steps: SerializedChainStep[];
  annotations: SerializedAnnotation[];
}

interface SerializedChainStep {
  location: Location;
  action: string;
  args: string;
  output_type: string | null;
}

interface SerializedImpl {
  location: Location;
  target: string;
  code: string;
  versions: SerializedImplVersion[];
  files: SerializedImplFile[];
}

interface SerializedImplVersion {
  location: Location;
  name: string;
  status: 'active' | 'dormant';
  reason: string | null;
  code: string;
}

interface SerializedImplFile {
  location: Location;
  path: string;
  code: string;
}

interface SerializedUnknownBlock {
  location: Location;
  name: string;
  body: string;
  properties: Record<string, unknown>;
}

interface SerializedAnnotation {
  kind: 'delta' | 'history';
  text: string;
  location: Location;
}

// Convert a PropertyValue into a plain JSON-friendly value.
// - string → raw string
// - array → array of raw strings (as the parser stores them)
// - raw → attempt to coerce to number/bool, otherwise return as string
function serializePropertyValue(pv: PropertyValue): unknown {
  if (pv.kind === 'string') return pv.value;
  if (pv.kind === 'array') return pv.items;
  // kind === 'raw' — try lightweight coercion so consumers see `150` not "150"
  const v = pv.value.trim();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null') return null;
  // number (int or float, optional sign)
  if (/^-?\d+(\.\d+)?$/.test(v)) {
    const n = Number(v);
    if (!Number.isNaN(n)) return n;
  }
  return v;
}

function serializePropertyMap(
  props: Record<string, PropertyValue>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    out[k] = serializePropertyValue(v);
  }
  return out;
}

function serializeAnnotation(a: Annotation): SerializedAnnotation {
  return {
    kind: a.type === 'DeltaAnnotation' ? 'delta' : 'history',
    text: a.text,
    location: a.location,
  };
}

function serializeHeader(h: HeaderBlock): SerializedHeader {
  return {
    location: h.location,
    properties: serializePropertyMap(h.properties),
    annotations: h.annotations.map(serializeAnnotation),
  };
}

function serializeExtension(e: ExtensionDeclaration): SerializedExtension {
  return {
    location: e.location,
    name: e.name,
    version: e.version,
    properties: serializePropertyMap(e.properties),
    schema: serializePropertyMap(e.schema),
  };
}

function serializeImport(i: ImportDeclaration): SerializedImport {
  return { location: i.location, path: i.path, alias: i.alias };
}

function extractString(pv: PropertyValue | undefined): string | null {
  if (!pv) return null;
  if (pv.kind === 'string') return pv.value;
  if (pv.kind === 'raw') return pv.value;
  return null;
}

function extractArray(pv: PropertyValue | undefined): string[] {
  if (!pv) return [];
  if (pv.kind === 'array') return pv.items;
  return [];
}

function serializeGuarantee(g: Guarantee): SerializedGuarantee {
  // Guarantees can have multiple sibling `constraint:` lines — each one
  // declares a named field (e.g. `constraint: min_seconds = 118`). We merge
  // them into one `constraints` object in the JSON output, since a guarantee
  // conceptually has one constraint set with many fields, not many atomic
  // constraints.
  //
  // Source: `propertiesList['constraint']` (preserved by the parser in
  // source order). `properties['constraint']` only carries the last value
  // — don't use it here.
  //
  // Inner-field collisions (two `constraint: min_seconds = X` lines for
  // the same inner key) resolve last-wins silently. Real collisions are
  // rare; silent loss on the unnamed-constraint path (`_`) is preserved
  // for parity with raw values that don't match the `name = value` shape.
  const constraints: Record<string, unknown> = {};
  const rawConstraints = g.propertiesList['constraint'] ?? [];
  for (const c of rawConstraints) {
    if (c.kind !== 'raw') continue;
    const m = c.value.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
    if (m) {
      constraints[m[1]] = serializePropertyValue({ kind: 'raw', value: m[2] });
    } else {
      constraints['_'] = c.value;
    }
  }
  return {
    location: g.location,
    name: g.name,
    description: extractString(g.properties['description']),
    constraints,
    properties: serializePropertyMap(g.properties),
    annotations: g.annotations.map(serializeAnnotation),
  };
}

function serializeBehavior(b: Behavior): SerializedBehavior {
  return {
    location: b.location,
    name: b.name,
    properties: serializePropertyMap(b.properties),
    annotations: b.annotations.map(serializeAnnotation),
  };
}

function serializeVersion(v: VersionBlock): SerializedVersion {
  return {
    location: v.location,
    name: v.name,
    status: v.status,
    reason: v.reason,
    properties: serializePropertyMap(v.properties),
  };
}

function serializeModule(m: ModuleDeclaration): SerializedModule {
  return {
    location: m.location,
    name: m.name,
    serves: extractArray(m.properties['serves']),
    op: extractString(m.properties['op']),
    kept_from: extractString(m.properties['kept_from']),
    properties: serializePropertyMap(m.properties),
    versions: m.versions.map(serializeVersion),
    annotations: m.annotations.map(serializeAnnotation),
  };
}

function serializeChainStep(s: ChainStep): SerializedChainStep {
  return {
    location: s.location,
    action: s.action,
    args: s.args,
    output_type: s.outputType ?? null,
  };
}

function serializeTransition(t: Transition): SerializedTransition {
  return {
    location: t.location,
    on_event: t.event,
    from_actor: t.source,
    steps: t.chain.map(serializeChainStep),
    annotations: t.annotations.map(serializeAnnotation),
  };
}

function serializeImplVersion(v: ImplVersionBlock): SerializedImplVersion {
  return {
    location: v.location,
    name: v.name,
    status: v.status,
    reason: v.reason,
    code: v.code,
  };
}

function serializeImplFile(f: ImplFileBlock): SerializedImplFile {
  return { location: f.location, path: f.path, code: f.code };
}

function serializeImpl(i: ImplBlock): SerializedImpl {
  return {
    location: i.location,
    target: i.target,
    code: i.code,
    versions: i.versions.map(serializeImplVersion),
    files: i.files.map(serializeImplFile),
  };
}

// The parser stores every `@identifier { ... }` block that isn't a core
// reserved word as an UnknownBlock with `body` captured verbatim. To expose
// structured properties (bpm: 150, key: d_minor, ...) without forking the
// parser, we re-parse the body by wrapping it in a synthetic @header block
// inside a throwaway system. @header is a general-purpose property bag, so
// whatever property syntax the body uses passes through unchanged.
function parseUnknownBlockProperties(body: string): Record<string, unknown> {
  if (!body.trim()) return {};
  const wrapped = `system __retro_ast_probe__ {\n  @header {\n${body}\n  }\n}\n`;
  const result = parse(wrapped);
  if (!result.ok || !result.program.system.header) return {};
  return serializePropertyMap(result.program.system.header.properties);
}

function serializeUnknownBlock(u: UnknownBlock): SerializedUnknownBlock {
  return {
    location: u.location,
    name: u.name,
    body: u.body,
    properties: parseUnknownBlockProperties(u.body),
  };
}

function serializeSystem(sys: SystemDeclaration): AstOutput {
  return {
    system_name: sys.name,
    location: sys.location,
    header: sys.header ? serializeHeader(sys.header) : null,
    extensions: sys.extensions.map(serializeExtension),
    imports: sys.imports.map(serializeImport),
    future: sys.future
      ? {
          location: sys.future.location,
          guarantees: sys.future.guarantees.map(serializeGuarantee),
          behaviors: sys.future.behaviors.map(serializeBehavior),
        }
      : null,
    shape: sys.shape
      ? {
          location: sys.shape.location,
          modules: sys.shape.modules.map(serializeModule),
        }
      : null,
    flow: sys.flow
      ? {
          location: sys.flow.location,
          transitions: sys.flow.transitions.map(serializeTransition),
        }
      : null,
    impl: sys.impls.map(serializeImpl),
    extension_blocks: Object.fromEntries(
      sys.unknown.map(u => [u.name, serializeUnknownBlock(u)]),
    ),
  };
}

export function astCommand(): Command {
  return new Command('ast')
    .description('Emit the parsed AST of a .retro file as JSON on stdout')
    .argument('<file>', 'Path to .retro file')
    .option('--pretty', 'Pretty-print JSON with 2-space indent', true)
    .option('--compact', 'Disable pretty-printing (single-line JSON)')
    .action((file: string, opts: { pretty?: boolean; compact?: boolean }) => {
      let source: string;
      try {
        source = readFileSync(file, 'utf-8');
      } catch {
        console.error(chalk.red(`Cannot read file: ${file}`));
        process.exit(1);
      }

      const result = parse(source);
      if (!result.ok) {
        console.error(chalk.red('PARSE ERROR:'));
        for (const err of result.errors) {
          console.error(
            chalk.red(`  line ${err.line}:${err.column} — ${err.message}`),
          );
        }
        process.exit(1);
      }

      const out = serializeSystem(result.program.system);
      const compact = opts.compact === true;
      process.stdout.write(
        compact ? JSON.stringify(out) : JSON.stringify(out, null, 2),
      );
      process.stdout.write('\n');
    });
}

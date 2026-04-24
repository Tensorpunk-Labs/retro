// ── Token types ──────────────────────────────────────────────

export enum TokenType {
  // Symbols
  LeftBrace = 'LeftBrace',
  RightBrace = 'RightBrace',
  LeftParen = 'LeftParen',
  RightParen = 'RightParen',
  LeftBracket = 'LeftBracket',
  RightBracket = 'RightBracket',
  Comma = 'Comma',
  Colon = 'Colon',
  Arrow = 'Arrow',
  Dot = 'Dot',
  LessThan = 'LessThan',
  GreaterThan = 'GreaterThan',
  Equals = 'Equals',
  At = 'At',

  // Literals
  String = 'String',
  Number = 'Number',
  Identifier = 'Identifier',

  // Whitespace (significant for property parsing)
  Newline = 'Newline',

  // Special
  EOF = 'EOF',
}

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  column: number;
  offset: number;
}

// ── AST node types ───────────────────────────────────────────

export type PropertyValue =
  | { kind: 'string'; value: string }
  | { kind: 'array'; items: string[] }
  | { kind: 'raw'; value: string };

export interface Location {
  line: number;
  column: number;
}

// Root
export interface RetroProgram {
  type: 'Program';
  comment: string | null;
  system: SystemDeclaration;
}

export interface SystemDeclaration {
  type: 'SystemDeclaration';
  name: string;
  header: HeaderBlock | null;
  future: FutureBlock | null;
  shape: ShapeBlock | null;
  flow: FlowBlock | null;
  impls: ImplBlock[];
  extensions: ExtensionDeclaration[];
  imports: ImportDeclaration[];
  unknown: UnknownBlock[];
  location: Location;
}

// @import "path" as Alias — pulls another .retro file into this system's
// namespace under the given alias. Cross-file references take the form
// `Alias.Thing` and resolve against the imported program's exported
// surface (its @future guarantees and @shape modules).
export interface ImportDeclaration {
  type: 'ImportDeclaration';
  path: string;
  alias: string;
  location: Location;
}

// @header — optional agent intropoint / universal project metadata.
// `summary` is required when the block is present; all other fields are
// optional. Stored as generic properties so new fields (license, related,
// version) can be added without a parser change.
export interface HeaderBlock {
  type: 'HeaderBlock';
  properties: Record<string, PropertyValue>;
  // Ordered list of every value seen for each key. For single-occurrence
  // keys this is a length-1 array whose only element equals `properties[key]`.
  // For repeated keys (e.g. multiple `constraint:` lines in a guarantee)
  // this preserves every value in source order — while `properties` keeps
  // last-wins for backward compat with existing single-value consumers.
  propertiesList: Record<string, PropertyValue[]>;
  annotations: Annotation[];
  location: Location;
}

// @extension — Tier-2 extensibility declaration. Names a domain vocabulary
// ("logistics.stellar", "hardware.timing", etc.) and optionally defines the
// schema for its blocks. Real schema enforcement is a follow-up; Tier-2
// currently parses and records the declaration so CLI + docs can surface it.
export interface ExtensionDeclaration {
  type: 'ExtensionDeclaration';
  name: string;
  version: string;
  properties: Record<string, PropertyValue>;
  schema: Record<string, PropertyValue>;
  location: Location;
}

// Unknown / Tier-1 passthrough block — any `@identifier { ... }` that is
// not a reserved core block or @extension declaration. Parsed structurally,
// preserved verbatim, validated only as "detected extension" info.
export interface UnknownBlock {
  type: 'UnknownBlock';
  name: string;
  properties: Record<string, PropertyValue>;
  annotations: Annotation[];
  body: string;
  location: Location;
}

// @future
export interface FutureBlock {
  type: 'FutureBlock';
  guarantees: Guarantee[];
  behaviors: Behavior[];
  location: Location;
}

export interface Guarantee {
  type: 'Guarantee';
  name: string;
  properties: Record<string, PropertyValue>;
  /** See `HeaderBlock.propertiesList` — ordered per-key value list,
   *  length-1 for single-occurrence keys, full list for repeated keys
   *  (e.g. multiple `constraint:` lines). */
  propertiesList: Record<string, PropertyValue[]>;
  annotations: Annotation[];
  location: Location;
}

export interface Behavior {
  type: 'Behavior';
  name: string;
  properties: Record<string, PropertyValue>;
  /** Ordered per-key value list. See `Guarantee.propertiesList`. */
  propertiesList: Record<string, PropertyValue[]>;
  annotations: Annotation[];
  location: Location;
}

// @shape
export interface ShapeBlock {
  type: 'ShapeBlock';
  modules: ModuleDeclaration[];
  location: Location;
}

export interface ModuleDeclaration {
  type: 'ModuleDeclaration';
  name: string;
  properties: Record<string, PropertyValue>;
  /** Ordered per-key value list. See `Guarantee.propertiesList`. */
  propertiesList: Record<string, PropertyValue[]>;
  versions: VersionBlock[];
  annotations: Annotation[];
  location: Location;
}

export interface VersionBlock {
  type: 'VersionBlock';
  name: string;
  status: 'active' | 'dormant';
  reason: string | null;
  properties: Record<string, PropertyValue>;
  /** Ordered per-key value list. See `Guarantee.propertiesList`. */
  propertiesList: Record<string, PropertyValue[]>;
  location: Location;
}

// @flow
export interface FlowBlock {
  type: 'FlowBlock';
  transitions: Transition[];
  location: Location;
}

export interface Transition {
  type: 'Transition';
  event: string;
  source: string;
  chain: ChainStep[];
  annotations: Annotation[];
  location: Location;
}

export interface ChainStep {
  type: 'ChainStep';
  action: string;
  args: string;
  outputType?: string;
  location: Location;
}

// @impl
export interface ImplBlock {
  type: 'ImplBlock';
  target: string;
  code: string;
  versions: ImplVersionBlock[];
  files: ImplFileBlock[];
  location: Location;
}

export interface ImplVersionBlock {
  type: 'ImplVersionBlock';
  name: string;
  status: 'active' | 'dormant';
  reason: string | null;
  code: string;
  location: Location;
}

export interface ImplFileBlock {
  type: 'ImplFileBlock';
  path: string;
  code: string;
  location: Location;
}

// Annotations
export type Annotation = DeltaAnnotation | HistoryAnnotation;

export interface DeltaAnnotation {
  type: 'DeltaAnnotation';
  text: string;
  location: Location;
}

export interface HistoryAnnotation {
  type: 'HistoryAnnotation';
  text: string;
  location: Location;
}

// ── Parse result ─────────────────────────────────────────────

export interface ParseError {
  message: string;
  line: number;
  column: number;
}

export type ParseResult =
  | { ok: true; program: RetroProgram }
  | { ok: false; errors: ParseError[] };

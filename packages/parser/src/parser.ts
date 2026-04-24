import { Lexer } from './lexer.js';
import {
  Token, TokenType, ParseResult, ParseError, RetroProgram,
  SystemDeclaration, HeaderBlock, ExtensionDeclaration, ImportDeclaration, UnknownBlock,
  FutureBlock, Guarantee, Behavior,
  ShapeBlock, ModuleDeclaration, VersionBlock,
  FlowBlock, Transition, ChainStep,
  ImplBlock, ImplVersionBlock, ImplFileBlock,
  Annotation, DeltaAnnotation, HistoryAnnotation,
  PropertyValue, Location,
} from './types.js';

// Reserved block names handled by first-class parse paths. Anything else
// is treated as a Tier-1 UnknownBlock passthrough.
const RESERVED_BLOCKS = new Set(['header', 'future', 'shape', 'flow', 'impl', 'extension', 'import']);

export function parse(source: string): ParseResult {
  const parser = new Parser(source);
  return parser.parse();
}

export class Parser {
  private source: string;
  private lexer: Lexer;
  private tokens: Token[] = [];
  private pos = 0;
  private errors: ParseError[] = [];

  constructor(source: string) {
    this.source = source;
    this.lexer = new Lexer(source);
  }

  parse(): ParseResult {
    this.tokens = this.lexer.tokenize();
    this.pos = 0;

    try {
      this.skipNewlines();
      const comment = this.parseLeadingComment();
      const system = this.parseSystem();
      return { ok: true, program: { type: 'Program', comment, system } };
    } catch {
      if (this.errors.length === 0) {
        const tok = this.current();
        this.errors.push({ message: 'Unexpected parse error', line: tok.line, column: tok.column });
      }
      return { ok: false, errors: this.errors };
    }
  }

  // ── Helpers ──────────────────────────────────────────────

  private current(): Token {
    return this.tokens[this.pos] ?? { type: TokenType.EOF, value: '', line: 0, column: 0 };
  }

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? { type: TokenType.EOF, value: '', line: 0, column: 0 };
  }

  private advance(): Token {
    const tok = this.current();
    this.pos++;
    return tok;
  }

  private expect(type: TokenType, value?: string): Token {
    const tok = this.current();
    if (tok.type !== type || (value !== undefined && tok.value !== value)) {
      this.error(`Expected ${value ?? type}, got '${tok.value}' (${tok.type})`);
    }
    return this.advance();
  }

  private expectIdent(value: string): Token {
    return this.expect(TokenType.Identifier, value);
  }

  private check(type: TokenType, value?: string): boolean {
    const tok = this.current();
    return tok.type === type && (value === undefined || tok.value === value);
  }

  private checkIdent(value: string): boolean {
    return this.check(TokenType.Identifier, value);
  }

  private match(type: TokenType, value?: string): boolean {
    if (this.check(type, value)) {
      this.advance();
      return true;
    }
    return false;
  }

  private skipNewlines(): void {
    while (this.check(TokenType.Newline)) this.advance();
  }

  private loc(): Location {
    const tok = this.current();
    return { line: tok.line, column: tok.column };
  }

  private error(message: string): never {
    const tok = this.current();
    const err: ParseError = { message, line: tok.line, column: tok.column };
    this.errors.push(err);
    throw new Error(message);
  }

  /**
   * Extract raw source text from inside a brace-delimited block.
   * Takes the opening `{` token, finds the matching `}` via brace-counting
   * on the raw source, extracts verbatim text, and advances the token
   * position past the closing `}`.
   */
  private extractRawFromBrace(openBrace: Token): string {
    // Start right after the `{` character in the source
    const startOffset = openBrace.offset + 1;

    // Brace-count on raw source to find matching `}`
    let depth = 1;
    let i = startOffset;
    while (i < this.source.length && depth > 0) {
      const ch = this.source[i];
      // Skip string literals (double, single, and backtick)
      if (ch === '"' || ch === "'" || ch === '`') {
        const quote = ch;
        i++;
        while (i < this.source.length && this.source[i] !== quote) {
          if (this.source[i] === '\\') i++;
          i++;
        }
        i++;
        continue;
      }
      // Skip line comments (// for JS/TS, # for Python)
      if (ch === '/' && i + 1 < this.source.length && this.source[i + 1] === '/') {
        while (i < this.source.length && this.source[i] !== '\n') i++;
        continue;
      }
      if (ch === '#') {
        while (i < this.source.length && this.source[i] !== '\n') i++;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      if (depth > 0) i++;
    }

    // i points to the matching `}`
    const rawContent = this.source.slice(startOffset, i).trim();

    // Advance token position past the closing `}`
    while (this.pos < this.tokens.length) {
      const tok = this.tokens[this.pos];
      if (tok.type === TokenType.EOF) break;
      if (tok.offset >= i) {
        if (tok.type === TokenType.RightBrace) this.pos++;
        break;
      }
      this.pos++;
    }

    return rawContent;
  }

  // ── Leading comment ────────────────────────────────────

  private parseLeadingComment(): string | null {
    // Comments are skipped by the lexer, so we don't capture them in v1.
    // Future: add comment token support for the init prompt.
    return null;
  }

  // ── System ─────────────────────────────────────────────

  private parseSystem(): SystemDeclaration {
    const location = this.loc();
    this.expectIdent('system');
    const name = this.expect(TokenType.Identifier).value;
    this.skipNewlines();
    this.expect(TokenType.LeftBrace);

    const system: SystemDeclaration = {
      type: 'SystemDeclaration',
      name,
      header: null,
      future: null,
      shape: null,
      flow: null,
      impls: [],
      extensions: [],
      imports: [],
      unknown: [],
      location,
    };

    this.skipNewlines();
    while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
      if (this.check(TokenType.At)) {
        const nextTok = this.peek(1);
        if (nextTok.value === 'header') {
          this.advance(); // @
          this.advance(); // header
          this.skipNewlines();
          system.header = this.parseHeaderBlock();
        } else if (nextTok.value === 'import') {
          this.advance(); // @
          this.advance(); // import
          system.imports.push(this.parseImportDeclaration());
        } else if (nextTok.value === 'extension') {
          this.advance(); // @
          this.advance(); // extension
          system.extensions.push(this.parseExtensionDeclaration());
        } else if (nextTok.value === 'future') {
          this.advance(); // @
          this.advance(); // future
          this.skipNewlines();
          system.future = this.parseFutureBlock();
        } else if (nextTok.value === 'shape') {
          this.advance(); // @
          this.advance(); // shape
          this.skipNewlines();
          system.shape = this.parseShapeBlock();
        } else if (nextTok.value === 'flow') {
          this.advance(); // @
          this.advance(); // flow
          this.skipNewlines();
          system.flow = this.parseFlowBlock();
        } else if (nextTok.value === 'impl') {
          this.advance(); // @
          this.advance(); // impl
          system.impls.push(this.parseImplBlock());
        } else {
          // Tier-1 passthrough: any other @identifier becomes an UnknownBlock.
          system.unknown.push(this.parseUnknownBlock());
        }
      } else {
        this.advance(); // skip unexpected tokens
      }
      this.skipNewlines();
    }

    this.expect(TokenType.RightBrace);
    return system;
  }

  // ── @header ────────────────────────────────────────────

  private parseHeaderBlock(): HeaderBlock {
    const location = this.loc();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const { properties, propertiesList, annotations } = this.parsePropertiesAndAnnotations();

    this.expect(TokenType.RightBrace);
    return { type: 'HeaderBlock', properties, propertiesList, annotations, location };
  }

  // ── @import ────────────────────────────────────────────

  private parseImportDeclaration(): ImportDeclaration {
    const location = this.loc();
    // Already consumed @import. Syntax:
    //   @import "./relative/path.retro" as Alias
    const pathTok = this.expect(TokenType.String);
    this.skipNewlines();
    this.expectIdent('as');
    const aliasTok = this.expect(TokenType.Identifier);
    return {
      type: 'ImportDeclaration',
      path: pathTok.value,
      alias: aliasTok.value,
      location,
    };
  }

  // ── @extension ─────────────────────────────────────────

  private parseExtensionDeclaration(): ExtensionDeclaration {
    const location = this.loc();
    // Already consumed @extension. Syntax:
    //   @extension "name" version "x.y" { schema: { ... }  ...props }
    const nameTok = this.expect(TokenType.String);
    this.skipNewlines();
    this.expectIdent('version');
    const versionTok = this.expect(TokenType.String);
    this.skipNewlines();

    const properties: Record<string, PropertyValue> = {};
    const schema: Record<string, PropertyValue> = {};

    if (this.check(TokenType.LeftBrace)) {
      this.advance();
      this.skipNewlines();
      while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
        if (
          this.check(TokenType.Identifier) &&
          this.peek(1).type === TokenType.Colon
        ) {
          const key = this.advance().value;
          this.advance(); // colon
          this.skipNewlines();
          if (key === 'schema' && this.check(TokenType.LeftBrace)) {
            this.advance();
            this.skipNewlines();
            while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
              if (
                this.check(TokenType.Identifier) &&
                this.peek(1).type === TokenType.Colon
              ) {
                const sKey = this.advance().value;
                this.advance();
                schema[sKey] = this.parsePropertyValue();
              } else {
                this.advance();
              }
              this.skipNewlines();
            }
            this.expect(TokenType.RightBrace);
          } else {
            properties[key] = this.parsePropertyValue();
          }
        } else {
          this.advance();
        }
        this.skipNewlines();
      }
      this.expect(TokenType.RightBrace);
    }

    return {
      type: 'ExtensionDeclaration',
      name: nameTok.value,
      version: versionTok.value,
      properties,
      schema,
      location,
    };
  }

  // ── Tier-1 UnknownBlock passthrough ────────────────────

  private parseUnknownBlock(): UnknownBlock {
    const location = this.loc();
    this.expect(TokenType.At);
    const nameTok = this.expect(TokenType.Identifier);
    this.skipNewlines();

    // Bare `@foo` with no body — record an empty block and move on.
    if (!this.check(TokenType.LeftBrace)) {
      return {
        type: 'UnknownBlock',
        name: nameTok.value,
        properties: {},
        annotations: [],
        body: '',
        location,
      };
    }

    // Tier-1: capture the body verbatim. Structured access is a Tier-2
    // concern once @extension declares a schema. Using extractRawFromBrace
    // keeps the token cursor aligned with the closing `}`.
    const openBrace = this.expect(TokenType.LeftBrace);
    const body = this.extractRawFromBrace(openBrace);

    return {
      type: 'UnknownBlock',
      name: nameTok.value,
      properties: {},
      annotations: [],
      body,
      location,
    };
  }

  // ── @future ────────────────────────────────────────────

  private parseFutureBlock(): FutureBlock {
    const location = this.loc();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const guarantees: Guarantee[] = [];
    const behaviors: Behavior[] = [];

    while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
      if (this.checkIdent('guarantee')) {
        guarantees.push(this.parseGuarantee());
      } else if (this.checkIdent('behavior')) {
        behaviors.push(this.parseBehavior());
      } else if (this.check(TokenType.At)) {
        // Annotations at the block level — skip for now
        this.advance();
        this.advance();
      } else {
        this.advance();
      }
      this.skipNewlines();
    }

    this.expect(TokenType.RightBrace);
    return { type: 'FutureBlock', guarantees, behaviors, location };
  }

  private parseGuarantee(): Guarantee {
    const location = this.loc();
    this.expectIdent('guarantee');
    const name = this.expect(TokenType.Identifier).value;
    this.skipNewlines();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const { properties, propertiesList, annotations } = this.parsePropertiesAndAnnotations();

    this.expect(TokenType.RightBrace);
    return { type: 'Guarantee', name, properties, propertiesList, annotations, location };
  }

  private parseBehavior(): Behavior {
    const location = this.loc();
    this.expectIdent('behavior');
    const name = this.expect(TokenType.Identifier).value;
    this.skipNewlines();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const { properties, propertiesList, annotations } = this.parsePropertiesAndAnnotations();

    this.expect(TokenType.RightBrace);
    return { type: 'Behavior', name, properties, propertiesList, annotations, location };
  }

  // ── @shape ─────────────────────────────────────────────

  private parseShapeBlock(): ShapeBlock {
    const location = this.loc();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const modules: ModuleDeclaration[] = [];

    while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
      if (this.checkIdent('module')) {
        modules.push(this.parseModule());
      } else {
        this.advance();
      }
      this.skipNewlines();
    }

    this.expect(TokenType.RightBrace);
    return { type: 'ShapeBlock', modules, location };
  }

  private parseModule(): ModuleDeclaration {
    const location = this.loc();
    this.expectIdent('module');
    const name = this.expect(TokenType.Identifier).value;
    this.skipNewlines();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const properties: Record<string, PropertyValue> = {};
    const propertiesList: Record<string, PropertyValue[]> = {};
    const versions: VersionBlock[] = [];
    const annotations: Annotation[] = [];

    while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
      if (this.check(TokenType.At) && this.peek(1).value === 'version') {
        versions.push(this.parseVersionBlock());
      } else if (this.check(TokenType.At) && (this.peek(1).value === 'delta' || this.peek(1).value === 'history')) {
        annotations.push(this.parseAnnotation());
      } else if (this.check(TokenType.Identifier) && this.peek(1).type === TokenType.Colon) {
        const key = this.advance().value;
        this.advance(); // colon
        const value = this.parsePropertyValue();
        properties[key] = value;
        (propertiesList[key] ??= []).push(value);
      } else {
        this.advance();
      }
      this.skipNewlines();
    }

    this.expect(TokenType.RightBrace);
    return { type: 'ModuleDeclaration', name, properties, propertiesList, versions, annotations, location };
  }

  private parseVersionBlock(): VersionBlock {
    const location = this.loc();
    this.expect(TokenType.At); // @
    this.expectIdent('version');
    this.expect(TokenType.LeftParen);

    const name = this.expect(TokenType.String).value;
    this.expect(TokenType.Comma);
    this.skipNewlines();
    const statusTok = this.expect(TokenType.Identifier);
    const status = statusTok.value as 'active' | 'dormant';

    let reason: string | null = null;
    if (this.match(TokenType.Comma)) {
      this.skipNewlines();
      this.expectIdent('reason');
      this.expect(TokenType.Colon);
      reason = this.expect(TokenType.String).value;
    }

    this.expect(TokenType.RightParen);
    this.skipNewlines();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const properties: Record<string, PropertyValue> = {};
    const propertiesList: Record<string, PropertyValue[]> = {};
    while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
      if (this.check(TokenType.Identifier) && this.peek(1).type === TokenType.Colon) {
        const key = this.advance().value;
        this.advance(); // colon
        const value = this.parsePropertyValue();
        properties[key] = value;
        (propertiesList[key] ??= []).push(value);
      } else {
        this.advance();
      }
      this.skipNewlines();
    }

    this.expect(TokenType.RightBrace);
    return { type: 'VersionBlock', name, status, reason, properties, propertiesList, location };
  }

  // ── @flow ──────────────────────────────────────────────

  private parseFlowBlock(): FlowBlock {
    const location = this.loc();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const transitions: Transition[] = [];

    while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
      if (this.checkIdent('on')) {
        transitions.push(this.parseTransition());
      } else {
        this.advance();
      }
      this.skipNewlines();
    }

    this.expect(TokenType.RightBrace);
    return { type: 'FlowBlock', transitions, location };
  }

  private parseTransition(): Transition {
    const location = this.loc();
    this.expectIdent('on');
    const event = this.expect(TokenType.Identifier).value;
    this.expectIdent('from');
    const source = this.expect(TokenType.Identifier).value;
    this.skipNewlines();
    this.expect(TokenType.LeftBrace);
    this.skipNewlines();

    const chain: ChainStep[] = [];
    const annotations: Annotation[] = [];

    // Parse chains — a transition can contain multiple sequential chains
    // separated by blank lines / comments (e.g. pipeline phases)
    while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
      // New chain start: identifier followed by '('
      if (this.check(TokenType.Identifier) && this.peek(1).type === TokenType.LeftParen) {
        chain.push(this.parseChainStep());
        this.skipNewlines();

        // Follow arrows (-> TypeName -> step)
        while (this.check(TokenType.Arrow)) {
          this.advance(); // ->
          this.skipNewlines();

          // Check if this is a type annotation (capitalized identifier NOT followed by '(')
          const tok = this.current();
          if (tok.type === TokenType.Identifier) {
            const firstChar = tok.value[0];
            const isPascalCase =
              firstChar === firstChar.toUpperCase() && firstChar !== firstChar.toLowerCase();

            let peekOffset = 1;
            while (this.peek(peekOffset).type === TokenType.Newline) peekOffset++;
            const afterIdent = this.peek(peekOffset);
            const followedByParen = afterIdent.type === TokenType.LeftParen;

            if (isPascalCase && !followedByParen) {
              // Typed arrow annotation: `-> TypeName ->` or terminal `-> TypeName`
              const typeName = this.advance().value;
              if (chain.length > 0) {
                chain[chain.length - 1].outputType = typeName;
              }
              this.skipNewlines();
              continue;
            }

            if (!isPascalCase && !followedByParen) {
              // Explicit error: user wrote `-> name` with a lowercase identifier
              // and no `(args)`. Neither valid as a typed arrow (needs PascalCase)
              // nor as a function call (needs parens).
              this.error(
                `After '->', expected either a type name (PascalCase, e.g. 'RoutePlan') ` +
                `or a function call like '${tok.value}(args)'. Got bare identifier '${tok.value}' ` +
                `without parens.`
              );
            }
          }

          chain.push(this.parseChainStep());
          this.skipNewlines();
        }
      } else if (this.check(TokenType.At) && (this.peek(1).value === 'delta' || this.peek(1).value === 'history')) {
        annotations.push(this.parseAnnotation());
      } else {
        this.advance(); // skip unexpected tokens
      }
      this.skipNewlines();
    }

    this.expect(TokenType.RightBrace);
    return { type: 'Transition', event, source, chain, annotations, location };
  }

  private parseChainStep(): ChainStep {
    const location = this.loc();
    const action = this.expect(TokenType.Identifier).value;
    this.expect(TokenType.LeftParen);

    // Capture args as raw text until matching )
    let depth = 1;
    let args = '';
    while (depth > 0 && !this.check(TokenType.EOF)) {
      const tok = this.current();
      if (tok.type === TokenType.LeftParen) depth++;
      else if (tok.type === TokenType.RightParen) {
        depth--;
        if (depth === 0) break;
      }
      if (tok.type === TokenType.Newline) {
        args += ' ';
      } else if (tok.type === TokenType.String) {
        args += `"${tok.value}"`;
      } else {
        if (args.length > 0 && !args.endsWith(' ') && !args.endsWith('(') && !args.endsWith('.')) {
          args += tok.type === TokenType.Dot || tok.type === TokenType.Comma ? '' : ' ';
        }
        args += tok.value;
      }
      this.advance();
    }
    this.expect(TokenType.RightParen);

    return { type: 'ChainStep', action, args: args.trim(), location };
  }

  // ── @impl ──────────────────────────────────────────────

  private parseImplBlock(): ImplBlock {
    const location = this.loc();
    // Already consumed @impl
    this.expect(TokenType.LeftParen);
    this.expectIdent('target');
    this.expect(TokenType.Colon);
    const target = this.expect(TokenType.Identifier).value;
    this.expect(TokenType.RightParen);
    this.skipNewlines();
    const openBrace = this.expect(TokenType.LeftBrace);

    // Check if impl contains @version blocks or raw code
    this.skipNewlines();

    if (this.check(TokenType.At) && this.peek(1).value === 'version') {
      const versions: ImplVersionBlock[] = [];
      while (this.check(TokenType.At) && this.peek(1).value === 'version') {
        versions.push(this.parseImplVersionBlock());
        this.skipNewlines();
      }
      this.expect(TokenType.RightBrace);
      return { type: 'ImplBlock', target, code: '', versions: versions, files: [], location };
    }

    if (this.checkIdent('file') && this.peek(1).type === TokenType.String) {
      const files: ImplFileBlock[] = [];
      while (this.checkIdent('file') && this.peek(1).type === TokenType.String) {
        files.push(this.parseImplFileBlock());
        this.skipNewlines();
      }
      this.expect(TokenType.RightBrace);
      return { type: 'ImplBlock', target, code: '', versions: [], files, location };
    }

    // Raw code — extract directly from source to preserve exact formatting.
    // Find source offset of the opening `{`, then brace-count on raw source.
    const code = this.extractRawFromBrace(openBrace);

    return { type: 'ImplBlock', target, code, versions: [], files: [], location };
  }

  private parseImplVersionBlock(): ImplVersionBlock {
    const location = this.loc();
    this.expect(TokenType.At);
    this.expectIdent('version');
    this.expect(TokenType.LeftParen);

    const name = this.expect(TokenType.String).value;
    this.expect(TokenType.Comma);
    this.skipNewlines();
    const statusTok = this.expect(TokenType.Identifier);
    const status = statusTok.value as 'active' | 'dormant';

    let reason: string | null = null;
    if (this.match(TokenType.Comma)) {
      this.skipNewlines();
      this.expectIdent('reason');
      this.expect(TokenType.Colon);
      reason = this.expect(TokenType.String).value;
    }

    this.expect(TokenType.RightParen);
    this.skipNewlines();
    const versionOpenBrace = this.expect(TokenType.LeftBrace);

    const code = this.extractRawFromBrace(versionOpenBrace);

    return { type: 'ImplVersionBlock', name, status, reason, code, location };
  }

  private parseImplFileBlock(): ImplFileBlock {
    const location = this.loc();
    this.expectIdent('file');
    const path = this.expect(TokenType.String).value;
    this.skipNewlines();
    const openBrace = this.expect(TokenType.LeftBrace);
    const code = this.extractRawFromBrace(openBrace);
    return { type: 'ImplFileBlock', path, code, location };
  }

  // ── Annotations ────────────────────────────────────────

  private parseAnnotation(): Annotation {
    const location = this.loc();
    this.expect(TokenType.At);
    const kind = this.expect(TokenType.Identifier).value;
    this.expect(TokenType.LeftParen);
    const text = this.expect(TokenType.String).value;
    this.expect(TokenType.RightParen);

    if (kind === 'delta') {
      return { type: 'DeltaAnnotation', text, location } satisfies DeltaAnnotation;
    }
    return { type: 'HistoryAnnotation', text, location } satisfies HistoryAnnotation;
  }

  // ── Properties ─────────────────────────────────────────

  private parsePropertiesAndAnnotations(): {
    properties: Record<string, PropertyValue>;
    propertiesList: Record<string, PropertyValue[]>;
    annotations: Annotation[];
  } {
    // `properties` keeps the last-value-wins shape for backward compat —
    // all existing consumers (validator, viz, status, tests) read this.
    //
    // `propertiesList` captures every value the parser saw for a key,
    // in source order. For most keys it's length-1; for repeated keys
    // (e.g. multiple `constraint:` lines in a @future guarantee) it's
    // the full ordered list. Consumers that need the full set read
    // from here — otherwise the last-wins view is fine.
    const properties: Record<string, PropertyValue> = {};
    const propertiesList: Record<string, PropertyValue[]> = {};
    const annotations: Annotation[] = [];

    while (!this.check(TokenType.RightBrace) && !this.check(TokenType.EOF)) {
      if (this.check(TokenType.At) && (this.peek(1).value === 'delta' || this.peek(1).value === 'history')) {
        annotations.push(this.parseAnnotation());
      } else if (this.check(TokenType.Identifier) && this.peek(1).type === TokenType.Colon) {
        const key = this.advance().value;
        this.advance(); // colon
        const value = this.parsePropertyValue();
        properties[key] = value;
        (propertiesList[key] ??= []).push(value);
      } else {
        this.advance();
      }
      this.skipNewlines();
    }

    return { properties, propertiesList, annotations };
  }

  private parsePropertyValue(): PropertyValue {
    this.skipNewlines();

    // String value
    if (this.check(TokenType.String)) {
      const value = this.advance().value;
      return { kind: 'string', value };
    }

    // Array value
    if (this.check(TokenType.LeftBracket)) {
      this.advance(); // [
      const items: string[] = [];
      while (!this.check(TokenType.RightBracket) && !this.check(TokenType.EOF)) {
        this.skipNewlines();
        if (this.check(TokenType.Identifier)) {
          items.push(this.advance().value);
        } else if (this.check(TokenType.String)) {
          items.push(this.advance().value);
        } else if (this.check(TokenType.Comma)) {
          this.advance();
        } else {
          this.advance(); // skip unexpected tokens to prevent infinite loop
        }
        this.skipNewlines();
      }
      this.expect(TokenType.RightBracket);
      return { kind: 'array', items };
    }

    // Raw value — consume tokens until newline, }, or @annotation
    let raw = '';
    while (
      !this.check(TokenType.Newline) &&
      !this.check(TokenType.RightBrace) &&
      !this.check(TokenType.EOF) &&
      !(this.check(TokenType.At) && (this.peek(1).value === 'delta' || this.peek(1).value === 'history' || this.peek(1).value === 'version'))
    ) {
      const tok = this.advance();
      // No space before/after dot (for decimals like 99.9 and accessors like Canvas.state)
      if (tok.type === TokenType.Dot) {
        raw += '.';
      } else if (raw.length > 0 && !raw.endsWith('.')) {
        raw += ' ' + tok.value;
      } else {
        raw += tok.value;
      }
    }
    return { kind: 'raw', value: raw.trim() };
  }
}

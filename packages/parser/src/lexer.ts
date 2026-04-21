import { Token, TokenType } from './types.js';

export class Lexer {
  private source: string;
  private pos = 0;
  private line = 1;
  private column = 1;
  private tokens: Token[] = [];

  constructor(source: string) {
    this.source = source;
  }

  tokenize(): Token[] {
    while (this.pos < this.source.length) {
      this.skipWhitespaceExceptNewlines();
      if (this.pos >= this.source.length) break;

      const ch = this.source[this.pos];

      if (ch === '\n') {
        this.push(TokenType.Newline, '\n');
        this.pos++;
        this.line++;
        this.column = 1;
        continue;
      }

      if (ch === '\r') {
        this.pos++;
        if (this.pos < this.source.length && this.source[this.pos] === '\n') {
          this.push(TokenType.Newline, '\n');
          this.pos++;
        }
        this.line++;
        this.column = 1;
        continue;
      }

      if (ch === '/' && this.pos + 1 < this.source.length && this.source[this.pos + 1] === '/') {
        this.skipLineComment();
        continue;
      }

      if (ch === '"') {
        this.readString();
        continue;
      }

      if (ch === '-' && this.pos + 1 < this.source.length && this.source[this.pos + 1] === '>') {
        this.push(TokenType.Arrow, '->');
        this.pos += 2;
        this.column += 2;
        continue;
      }

      const singleChar: Record<string, TokenType> = {
        '{': TokenType.LeftBrace,
        '}': TokenType.RightBrace,
        '(': TokenType.LeftParen,
        ')': TokenType.RightParen,
        '[': TokenType.LeftBracket,
        ']': TokenType.RightBracket,
        ',': TokenType.Comma,
        ':': TokenType.Colon,
        '.': TokenType.Dot,
        '<': TokenType.LessThan,
        '>': TokenType.GreaterThan,
        '=': TokenType.Equals,
        '@': TokenType.At,
      };

      if (singleChar[ch]) {
        this.push(singleChar[ch], ch);
        this.pos++;
        this.column++;
        continue;
      }

      if (this.isIdentStart(ch) || this.isDigit(ch)) {
        this.readIdentOrNumber();
        continue;
      }

      this.pos++;
      this.column++;
    }

    this.push(TokenType.EOF, '');
    return this.tokens;
  }

  private push(type: TokenType, value: string): void {
    this.tokens.push({ type, value, line: this.line, column: this.column, offset: this.pos });
  }

  private skipWhitespaceExceptNewlines(): void {
    while (this.pos < this.source.length) {
      const ch = this.source[this.pos];
      if (ch === ' ' || ch === '\t') {
        this.pos++;
        this.column++;
      } else {
        break;
      }
    }
  }

  private skipLineComment(): void {
    while (this.pos < this.source.length && this.source[this.pos] !== '\n') {
      this.pos++;
    }
  }

  private readString(): void {
    const startCol = this.column;
    this.pos++;
    this.column++;
    let value = '';

    while (this.pos < this.source.length && this.source[this.pos] !== '"') {
      if (this.source[this.pos] === '\\' && this.pos + 1 < this.source.length) {
        value += this.source[this.pos + 1];
        this.pos += 2;
        this.column += 2;
      } else {
        value += this.source[this.pos];
        this.pos++;
        this.column++;
      }
    }

    if (this.pos < this.source.length) {
      this.pos++;
      this.column++;
    }

    this.tokens.push({ type: TokenType.String, value, line: this.line, column: startCol, offset: this.pos });
  }

  private readIdentOrNumber(): void {
    const startCol = this.column;
    const start = this.pos;

    while (this.pos < this.source.length && this.isIdentPart(this.source[this.pos])) {
      this.pos++;
      this.column++;
    }

    const value = this.source.slice(start, this.pos);
    this.tokens.push({ type: TokenType.Identifier, value, line: this.line, column: startCol, offset: start });
  }

  private isIdentStart(ch: string): boolean {
    return /[a-zA-Z_]/.test(ch);
  }

  private isDigit(ch: string): boolean {
    return /[0-9]/.test(ch);
  }

  private isIdentPart(ch: string): boolean {
    return /[a-zA-Z0-9_\-]/.test(ch);
  }
}

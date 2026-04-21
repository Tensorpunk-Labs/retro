import { describe, it, expect } from 'vitest';
import { Lexer } from '../src/lexer.js';
import { TokenType } from '../src/types.js';

describe('Lexer', () => {
  it('tokenizes system keyword and identifier', () => {
    const lexer = new Lexer('system MyApp {');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.Identifier, value: 'system' });
    expect(tokens[1]).toMatchObject({ type: TokenType.Identifier, value: 'MyApp' });
    expect(tokens[2]).toMatchObject({ type: TokenType.LeftBrace });
  });

  it('tokenizes @-prefixed level keywords', () => {
    const lexer = new Lexer('@future { @shape { @flow { @impl(');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.At });
    expect(tokens[1]).toMatchObject({ type: TokenType.Identifier, value: 'future' });
    expect(tokens[2]).toMatchObject({ type: TokenType.LeftBrace });
    expect(tokens[3]).toMatchObject({ type: TokenType.At });
    expect(tokens[4]).toMatchObject({ type: TokenType.Identifier, value: 'shape' });
  });

  it('tokenizes string literals', () => {
    const lexer = new Lexer('"hello world"');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.String, value: 'hello world' });
  });

  it('tokenizes arrow operator', () => {
    const lexer = new Lexer('a -> b');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.Identifier, value: 'a' });
    expect(tokens[1]).toMatchObject({ type: TokenType.Arrow });
    expect(tokens[2]).toMatchObject({ type: TokenType.Identifier, value: 'b' });
  });

  it('tokenizes property with colon', () => {
    const lexer = new Lexer('scope: per_user');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.Identifier, value: 'scope' });
    expect(tokens[1]).toMatchObject({ type: TokenType.Colon });
    expect(tokens[2]).toMatchObject({ type: TokenType.Identifier, value: 'per_user' });
  });

  it('tokenizes array syntax', () => {
    const lexer = new Lexer('[StrokeEvent, UndoEvent]');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.LeftBracket });
    expect(tokens[1]).toMatchObject({ type: TokenType.Identifier, value: 'StrokeEvent' });
    expect(tokens[2]).toMatchObject({ type: TokenType.Comma });
    expect(tokens[3]).toMatchObject({ type: TokenType.Identifier, value: 'UndoEvent' });
    expect(tokens[4]).toMatchObject({ type: TokenType.RightBracket });
  });

  it('tokenizes comparison operators', () => {
    const lexer = new Lexer('latency < 200ms');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.Identifier, value: 'latency' });
    expect(tokens[1]).toMatchObject({ type: TokenType.LessThan });
    expect(tokens[2]).toMatchObject({ type: TokenType.Identifier, value: '200ms' });
  });

  it('skips single-line comments', () => {
    const lexer = new Lexer('a // comment\nb');
    const tokens = lexer.tokenize();
    const nonNewline = tokens.filter(t => t.type !== TokenType.Newline && t.type !== TokenType.EOF);
    expect(nonNewline).toHaveLength(2);
    expect(nonNewline[0]).toMatchObject({ type: TokenType.Identifier, value: 'a' });
    expect(nonNewline[1]).toMatchObject({ type: TokenType.Identifier, value: 'b' });
  });

  it('tracks line and column numbers', () => {
    const lexer = new Lexer('system\n  MyApp');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ line: 1, column: 1 });
    expect(tokens[2]).toMatchObject({ type: TokenType.Identifier, value: 'MyApp', line: 2, column: 3 });
  });

  it('tokenizes @version annotation', () => {
    const lexer = new Lexer('@version("ws", active)');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.At });
    expect(tokens[1]).toMatchObject({ type: TokenType.Identifier, value: 'version' });
    expect(tokens[2]).toMatchObject({ type: TokenType.LeftParen });
    expect(tokens[3]).toMatchObject({ type: TokenType.String, value: 'ws' });
    expect(tokens[4]).toMatchObject({ type: TokenType.Comma });
    expect(tokens[5]).toMatchObject({ type: TokenType.Identifier, value: 'active' });
    expect(tokens[6]).toMatchObject({ type: TokenType.RightParen });
  });

  it('tokenizes dot accessor', () => {
    const lexer = new Lexer('Canvas.state');
    const tokens = lexer.tokenize();
    expect(tokens[0]).toMatchObject({ type: TokenType.Identifier, value: 'Canvas' });
    expect(tokens[1]).toMatchObject({ type: TokenType.Dot });
    expect(tokens[2]).toMatchObject({ type: TokenType.Identifier, value: 'state' });
  });

  it('ends with EOF', () => {
    const lexer = new Lexer('');
    const tokens = lexer.tokenize();
    expect(tokens[tokens.length - 1].type).toBe(TokenType.EOF);
  });
});

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadProgram, walkModules, resolveAlias } from '../src/loader.js';

let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'retro-loader-'));
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

function write(rel: string, source: string) {
  const full = join(tmp, rel);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, source, 'utf8');
  return full;
}

describe('loadProgram', () => {
  it('loads a single .retro with no imports', () => {
    const path = write('root.retro', `
system Solo {
  @future {
    guarantee works { description: "ok" }
  }
}`);
    const result = loadProgram(path);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.program.modulesByPath.size).toBe(1);
    expect(result.program.aliasesAtRoot.size).toBe(0);
  });

  it('loads a root that imports one sibling .retro', () => {
    write('auth.retro', `
system Auth {
  @future {
    guarantee user_verifiable_offline { description: "no network on verify" }
  }
}`);
    const root = write('main.retro', `
system Main {
  @import "./auth.retro" as Auth
  @future {
    guarantee app_works { description: "ok" }
  }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.program.modulesByPath.size).toBe(2);
    expect(result.program.aliasesAtRoot.has('Auth')).toBe(true);
  });

  it('handles a diamond import (D loaded once)', () => {
    write('shared.retro', `
system Shared {
  @future {
    guarantee shared_thing { description: "ok" }
  }
}`);
    write('a.retro', `
system A {
  @import "./shared.retro" as Shared
  @future {
    guarantee a_thing { description: "ok" }
  }
}`);
    write('b.retro', `
system B {
  @import "./shared.retro" as Shared
  @future {
    guarantee b_thing { description: "ok" }
  }
}`);
    const root = write('root.retro', `
system Root {
  @import "./a.retro" as A
  @import "./b.retro" as B
  @future {
    guarantee root_thing { description: "ok" }
  }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // root + a + b + shared = 4 (shared loaded once, not twice)
    expect(result.program.modulesByPath.size).toBe(4);
  });

  it('detects a circular import (L003)', () => {
    write('a.retro', `
system A {
  @import "./b.retro" as B
  @future { guarantee g { description: "x" } }
}`);
    write('b.retro', `
system B {
  @import "./a.retro" as A
  @future { guarantee g { description: "x" } }
}`);
    const result = loadProgram(join(tmp, 'a.retro'));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some(e => e.code === 'L003')).toBe(true);
  });

  it('reports L001 when an imported file is missing', () => {
    const root = write('root.retro', `
system Root {
  @import "./does-not-exist.retro" as Ghost
  @future { guarantee g { description: "x" } }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some(e => e.code === 'L001')).toBe(true);
  });

  it('reports L002 when an imported file fails to parse', () => {
    write('broken.retro', `not a valid retro file at all`);
    const root = write('root.retro', `
system Root {
  @import "./broken.retro" as Broken
  @future { guarantee g { description: "x" } }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some(e => e.code === 'L002')).toBe(true);
  });

  it('reports L004 on duplicate alias in the same file', () => {
    write('a.retro', `
system A {
  @future { guarantee g { description: "x" } }
}`);
    write('b.retro', `
system B {
  @future { guarantee g { description: "x" } }
}`);
    const root = write('root.retro', `
system Root {
  @import "./a.retro" as Same
  @import "./b.retro" as Same
  @future { guarantee g { description: "x" } }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some(e => e.code === 'L004')).toBe(true);
  });

  it('resolves relative paths from the importing file (not the root)', () => {
    write('sub/leaf.retro', `
system Leaf {
  @future { guarantee g { description: "ok" } }
}`);
    write('sub/middle.retro', `
system Middle {
  @import "./leaf.retro" as Leaf
  @future { guarantee m { description: "ok" } }
}`);
    const root = write('root.retro', `
system Root {
  @import "./sub/middle.retro" as Mid
  @future { guarantee r { description: "ok" } }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Should have loaded root + middle + leaf = 3 modules.
    expect(result.program.modulesByPath.size).toBe(3);
  });
});

describe('resolveAlias', () => {
  it('resolves a dotted reference against the root alias map', () => {
    write('auth.retro', `
system Auth {
  @future { guarantee verifiable { description: "ok" } }
}`);
    const root = write('main.retro', `
system Main {
  @import "./auth.retro" as Auth
  @future { guarantee app { description: "ok" } }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const r = resolveAlias('Auth.verifiable', result.program);
    expect(r).not.toBeNull();
    expect(r?.alias).toBe('Auth');
    expect(r?.localName).toBe('verifiable');
  });

  it('returns null for unknown alias', () => {
    const root = write('root.retro', `
system Root {
  @future { guarantee g { description: "x" } }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(resolveAlias('Ghost.thing', result.program)).toBeNull();
  });

  it('returns null for non-dotted reference', () => {
    const root = write('root.retro', `
system Root {
  @future { guarantee g { description: "x" } }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(resolveAlias('plainName', result.program)).toBeNull();
  });
});

describe('walkModules', () => {
  it('yields every loaded module in discovery order', () => {
    write('child.retro', `
system Child {
  @future { guarantee g { description: "x" } }
}`);
    const root = write('root.retro', `
system Root {
  @import "./child.retro" as Child
  @future { guarantee g { description: "x" } }
}`);
    const result = loadProgram(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const seen = [...walkModules(result.program)];
    expect(seen).toHaveLength(2);
    expect(seen[0][1].system.name).toBe('Root');
    expect(seen[1][1].system.name).toBe('Child');
  });
});

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadProgram } from '@retro/loader';
import { validateLinked } from '../src/linked.js';

let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'retro-linked-'));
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

function loadAndValidate(rootRel: string) {
  const result = loadProgram(join(tmp, rootRel));
  if (!result.ok) throw new Error('load failed: ' + JSON.stringify(result.errors));
  return validateLinked(result.program);
}

describe('validateLinked', () => {
  it('returns single-file structural results for the root module', () => {
    write('root.retro', `
system Root {
  @future {
    guarantee g { description: "ok" }
  }
}`);
    const results = loadAndValidate('root.retro');
    const errors = results.filter(r => r.severity === 'error');
    expect(errors).toHaveLength(0);
  });

  it('runs structural rules on imported modules too', () => {
    // The imported file has S014 violation — @header without summary.
    write('imported.retro', `
system Imp {
  @header {
    owner: "anon"
  }
  @future {
    guarantee g { description: "ok" }
  }
}`);
    write('root.retro', `
system Root {
  @import "./imported.retro" as Imp
  @future {
    guarantee r { description: "ok" }
  }
}`);
    const results = loadAndValidate('root.retro');
    const s014 = results.filter(r => r.code === 'S014');
    expect(s014.length).toBeGreaterThan(0);
    // The error should be tagged with the imported file path.
    expect(s014[0].file).toBeDefined();
    expect(s014[0].file).not.toBe('<root>');
  });

  it('S019: cross-file module reference that does not resolve', () => {
    write('auth.retro', `
system Auth {
  @future { guarantee g { description: "ok" } }
  @shape {
    module RealService { state: ok }
  }
}`);
    write('root.retro', `
system Root {
  @import "./auth.retro" as Auth
  @future {
    guarantee r { description: "ok" }
  }
  @shape {
    module Frontend { state: ok }
  }
  @flow {
    on Click from User {
      handle(Auth.GhostService, payload)
    }
  }
}`);
    const results = loadAndValidate('root.retro');
    expect(results.some(r => r.code === 'S019')).toBe(true);
  });

  it('S019 does not fire when the cross-file module does resolve', () => {
    write('auth.retro', `
system Auth {
  @future { guarantee g { description: "ok" } }
  @shape {
    module RealService { state: ok }
  }
}`);
    write('root.retro', `
system Root {
  @import "./auth.retro" as Auth
  @future {
    guarantee r { description: "ok" }
  }
  @shape {
    module Frontend { state: ok }
  }
  @flow {
    on Click from User {
      handle(Auth.RealService, payload)
    }
  }
}`);
    const results = loadAndValidate('root.retro');
    expect(results.some(r => r.code === 'S019')).toBe(false);
  });

  it('does not flag bare in-file dotted refs (Module.field) as cross-file', () => {
    // No imports — `Canvas.state` is a normal in-file reference, must not
    // trigger S018/S019 from the cross-file checker.
    write('root.retro', `
system Root {
  @future { guarantee r { description: "ok" } }
  @shape {
    module Canvas { state: CRDT }
  }
  @flow {
    on Stroke from Client {
      merge(Canvas.state, event)
    }
  }
}`);
    const results = loadAndValidate('root.retro');
    expect(results.some(r => r.code === 'S018' || r.code === 'S019')).toBe(false);
  });
});

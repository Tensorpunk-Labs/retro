// packages/cli/tests/viz-state.test.ts

import { describe, it, expect } from 'vitest';
import { parse } from '@retro/parser';
import { validateStructural } from '@retro/validator';
import { extractVizState } from '../src/viz/state.js';
import type { VizState } from '../src/viz/state.js';

function getState(source: string): VizState {
  const result = parse(source);
  if (!result.ok) throw new Error('Parse failed: ' + result.errors[0].message);
  const validation = validateStructural(result.program);
  return extractVizState(result.program, validation);
}

describe('extractVizState', () => {
  it('returns stage 0 for an empty system', () => {
    const state = getState('system Empty {}');
    expect(state.system).toBe('Empty');
    expect(state.stage).toBe(0);
    expect(state.levels.future.filled).toBe(false);
    expect(state.levels.shape.filled).toBe(false);
    expect(state.levels.flow.filled).toBe(false);
    expect(state.levels.impl.filled).toBe(false);
  });

  it('returns stage 1 with guarantees when @future is filled', () => {
    const state = getState(`
system App {
  @future {
    guarantee speed {
      description: "fast"
      constraint: latency < 100ms
    }
    behavior export {
      scope: per_doc
    }
  }
}`);
    expect(state.stage).toBe(1);
    expect(state.levels.future.filled).toBe(true);
    expect(state.levels.future.guarantees).toEqual(['speed']);
    expect(state.levels.future.behaviors).toEqual(['export']);
  });

  it('returns stage 2 with modules when @future + @shape are filled', () => {
    const state = getState(`
system App {
  @future {
    guarantee speed { description: "fast" }
  }
  @shape {
    module Cache {
      serves: [speed]
      accepts: [Query]
      emits: [Result]
      @version("redis", active) {
        backend: redis
      }
      @version("memcached", dormant, reason: "less flexible") {
        backend: memcached
      }
    }
  }
}`);
    expect(state.stage).toBe(2);
    expect(state.levels.shape.filled).toBe(true);
    expect(state.levels.shape.modules).toHaveLength(1);
    expect(state.levels.shape.modules[0].name).toBe('Cache');
    expect(state.levels.shape.modules[0].serves).toEqual(['speed']);
    expect(state.levels.shape.modules[0].accepts).toEqual(['Query']);
    expect(state.levels.shape.modules[0].emits).toEqual(['Result']);
    expect(state.levels.shape.modules[0].activeVersion).toBe('redis');
  });

  it('returns stage 3 with transitions when @future + @shape + @flow are filled', () => {
    const state = getState(`
system App {
  @future {
    guarantee speed { description: "fast" }
  }
  @shape {
    module Cache {
      serves: [speed]
      accepts: [Query]
      emits: [Result]
    }
    module UI {
      accepts: [Result]
      emits: [DOMUpdate]
    }
  }
  @flow {
    on UserQuery from Client {
      lookup(Cache.store, query)
        -> Result
        -> render(UI.view, data)
    }
  }
}`);
    expect(state.stage).toBe(3);
    expect(state.levels.flow.filled).toBe(true);
    expect(state.levels.flow.transitions).toHaveLength(1);
    expect(state.levels.flow.transitions[0].event).toBe('UserQuery');
    expect(state.levels.flow.transitions[0].source).toBe('Client');
    expect(state.levels.flow.transitions[0].chain).toHaveLength(2);
    expect(state.levels.flow.transitions[0].chain[0].action).toBe('lookup');
    expect(state.levels.flow.transitions[0].chain[0].module).toBe('Cache');
    expect(state.levels.flow.transitions[0].chain[0].outputType).toBe('Result');
    expect(state.levels.flow.transitions[0].chain[1].action).toBe('render');
    expect(state.levels.flow.transitions[0].chain[1].module).toBe('UI');
  });

  it('returns stage 4 when all levels are filled including @impl with code', () => {
    const state = getState(`
system App {
  @future {
    guarantee speed { description: "fast" }
  }
  @shape {
    module Cache {
      serves: [speed]
      accepts: [Query]
      emits: [Result]
    }
  }
  @flow {
    on Query from Client {
      lookup(Cache.store, query)
        -> Result
    }
  }
  @impl(target: typescript) {
    const cache = new Map();
    function lookup(key: string) {
      const result = cache.get(key);
      if (!result) {
        console.log('Cache miss for key:', key);
        return null;
      }
      console.log('Cache hit for key:', key);
      return result;
    }
    function set(key: string, value: string) {
      cache.set(key, value);
    }
  }
}`);
    expect(state.stage).toBe(4);
    expect(state.levels.impl.filled).toBe(true);
    expect(state.levels.impl.targets).toEqual(['typescript']);
    expect(state.levels.impl.lineCount).toBeGreaterThan(0);
  });

  it('collects validation errors and warnings', () => {
    const state = getState(`
system App {
  @future {
    guarantee speed { description: "fast" }
    guarantee safety { description: "safe" }
  }
  @shape {
    module Cache {
      serves: [speed]
      accepts: [Query]
      emits: [Result]
    }
  }
}`);
    // safety guarantee is not served by any module -> S007 warning
    expect(state.validation.warnings).toBeGreaterThanOrEqual(1);
    expect(state.validation.results.some(r => r.code === 'S007')).toBe(true);
  });

  it('extracts file paths from multi-file @impl', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Core {
      serves: [g1]
      accepts: [Request]
      emits: [Response]
    }
  }
  @flow {
    on Request from Client {
      handle(Core.service, req)
    }
  }
  @impl(target: typescript) {
    file "src/index.ts" {
      import { add } from './utils';
      console.log('hello');
      console.log('result:', add(1, 2));
      console.log('starting app');
      const server = createServer();
      server.listen(3000);
    }
    file "src/utils.ts" {
      export function add(a: number, b: number): number {
        return a + b;
      }
      export function subtract(a: number, b: number): number {
        return a - b;
      }
    }
  }
}`;
    const result = parse(source);
    if (!result.ok) throw new Error('Parse failed');
    const state = extractVizState(result.program, []);
    expect(state.levels.impl.files).toEqual(['src/index.ts', 'src/utils.ts']);
    expect(state.levels.impl.filled).toBe(true);
    expect(state.levels.impl.lineCount).toBeGreaterThan(0);
    expect(state.stage).toBe(4);
  });

  it('handles module with no versions returning null activeVersion', () => {
    const state = getState(`
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Store {
      serves: [g1]
      accepts: [Data]
      emits: [Result]
    }
  }
}`);
    expect(state.levels.shape.modules[0].activeVersion).toBeNull();
  });
});

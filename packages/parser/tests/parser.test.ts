import { describe, it, expect } from 'vitest';
import { parse } from '../src/parser.js';
import type { DeltaAnnotation } from '../src/types.js';

describe('Parser', () => {
  describe('@future', () => {
    it('parses a system with a single guarantee', () => {
      const source = `
system MyApp {
  @future {
    guarantee uptime {
      description: "99.9% availability"
      constraint: availability > 99.9
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.name).toBe('MyApp');
      expect(result.program.system.future?.guarantees).toHaveLength(1);
      expect(result.program.system.future?.guarantees[0].name).toBe('uptime');
      expect(result.program.system.future?.guarantees[0].properties['description']).toEqual({
        kind: 'string',
        value: '99.9% availability',
      });
      expect(result.program.system.future?.guarantees[0].properties['constraint']).toEqual({
        kind: 'raw',
        value: 'availability > 99.9',
      });
      // propertiesList is populated in lockstep with properties — single-occurrence
      // keys land as length-1 arrays.
      expect(result.program.system.future?.guarantees[0].propertiesList['constraint']).toEqual([
        { kind: 'raw', value: 'availability > 99.9' },
      ]);
    });

    it('accumulates repeated constraint: lines in propertiesList (regression: last-wins bug)', () => {
      // Reproduces the bug reported by a downstream extension consumer's wandering-nebula session
      // (pkg_e503e6fbcda9491a81aac2714c445767). Before the fix, `properties`
      // kept only the last value. The fix: `propertiesList[key]` preserves
      // every value in source order, while `properties[key]` keeps its
      // original last-wins shape for backward compat.
      const source = `
system BookingEngine {
  @future {
    guarantee duration {
      description: "~123s at 125 BPM"
      constraint: min_seconds = 118
      constraint: max_seconds = 130
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const g = result.program.system.future?.guarantees[0];
      expect(g?.name).toBe('duration');
      // Backward-compat: `properties` still has last-wins
      expect(g?.properties['constraint']).toEqual({ kind: 'raw', value: 'max_seconds = 130' });
      // Fix: `propertiesList` has both, in source order
      expect(g?.propertiesList['constraint']).toEqual([
        { kind: 'raw', value: 'min_seconds = 118' },
        { kind: 'raw', value: 'max_seconds = 130' },
      ]);
    });

    it('parses a behavior declaration', () => {
      const source = `
system MyApp {
  @future {
    behavior undo {
      scope: per_user
      depth: unbounded
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.future?.behaviors).toHaveLength(1);
      expect(result.program.system.future?.behaviors[0].name).toBe('undo');
      expect(result.program.system.future?.behaviors[0].properties['scope']).toEqual({
        kind: 'raw',
        value: 'per_user',
      });
    });

    it('parses multiple guarantees and behaviors', () => {
      const source = `
system MyApp {
  @future {
    guarantee speed {
      constraint: latency < 200ms
    }
    guarantee safety {
      description: "no data loss"
    }
    behavior undo {
      scope: per_user
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.future?.guarantees).toHaveLength(2);
      expect(result.program.system.future?.behaviors).toHaveLength(1);
    });
  });

  describe('@shape', () => {
    it('parses a module with properties', () => {
      const source = `
system MyApp {
  @future {
    guarantee g1 {
      description: "test"
    }
  }
  @shape {
    module Canvas {
      state: CRDT
      accepts: [StrokeEvent, UndoEvent]
      emits: [CanvasState]
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.shape?.modules).toHaveLength(1);
      const canvas = result.program.system.shape?.modules[0];
      expect(canvas?.name).toBe('Canvas');
      expect(canvas?.properties['state']).toEqual({ kind: 'raw', value: 'CRDT' });
      expect(canvas?.properties['accepts']).toEqual({
        kind: 'array',
        items: ['StrokeEvent', 'UndoEvent'],
      });
    });

    it('parses serves property on a module', () => {
      const source = `
system App {
  @future {
    guarantee delivery {
      description: "messages delivered"
    }
    guarantee ordering {
      description: "messages in order"
    }
  }
  @shape {
    module PriorityQueue {
      serves: [delivery, ordering]
      accepts: [IncomingNotification]
      emits: [RankedNotification]
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const mod = result.program.system.shape?.modules[0];
      expect(mod?.properties['serves']).toEqual({
        kind: 'array',
        items: ['delivery', 'ordering'],
      });
    });

    it('parses @version blocks inside a module', () => {
      const source = `
system MyApp {
  @future {
    guarantee g1 {
      description: "test"
    }
  }
  @shape {
    module Sync {
      @version("websocket", active) {
        protocol: ws
        direction: bidirectional
      }
      @version("sse", dormant, reason: "too slow") {
        protocol: sse
      }
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const sync = result.program.system.shape?.modules[0];
      expect(sync?.versions).toHaveLength(2);
      expect(sync?.versions[0].name).toBe('websocket');
      expect(sync?.versions[0].status).toBe('active');
      expect(sync?.versions[0].properties['protocol']).toEqual({ kind: 'raw', value: 'ws' });
      expect(sync?.versions[1].name).toBe('sse');
      expect(sync?.versions[1].status).toBe('dormant');
      expect(sync?.versions[1].reason).toBe('too slow');
    });
  });

  describe('@flow', () => {
    it('parses a transition with chain steps', () => {
      const source = `
system App {
  @future {
    guarantee g1 {
      description: "test"
    }
  }
  @shape {
    module Canvas {
      state: CRDT
    }
    module Sync {
      protocol: ws
    }
  }
  @flow {
    on StrokeEvent from Client {
      merge(Canvas.state, event)
        -> validate(Canvas.state)
        -> broadcast(Sync, Canvas.state)
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const flow = result.program.system.flow;
      expect(flow?.transitions).toHaveLength(1);
      expect(flow?.transitions[0].event).toBe('StrokeEvent');
      expect(flow?.transitions[0].source).toBe('Client');
      expect(flow?.transitions[0].chain).toHaveLength(3);
      expect(flow?.transitions[0].chain[0].action).toBe('merge');
      expect(flow?.transitions[0].chain[1].action).toBe('validate');
      expect(flow?.transitions[0].chain[2].action).toBe('broadcast');
    });

    it('parses typed arrows between chain steps', () => {
      const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Canvas {
      accepts: [StrokeEvent]
      emits: [CRDTOperation]
    }
    module Validator {
      accepts: [CRDTOperation]
      emits: [ValidatedState]
    }
    module Sync {
      accepts: [ValidatedState]
    }
  }
  @flow {
    on StrokeEvent from Client {
      merge(Canvas.state, event)
        -> CRDTOperation
        -> validate(Validator, op)
        -> ValidatedState
        -> broadcast(Sync, state)
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const chain = result.program.system.flow?.transitions[0].chain;
      expect(chain).toHaveLength(3);
      expect(chain![0].action).toBe('merge');
      expect(chain![0].outputType).toBe('CRDTOperation');
      expect(chain![1].action).toBe('validate');
      expect(chain![1].outputType).toBe('ValidatedState');
      expect(chain![2].action).toBe('broadcast');
      expect(chain![2].outputType).toBeUndefined();
    });

    it('parses flow chains without typed arrows (backward compat)', () => {
      const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Canvas { state: CRDT }
    module Sync { protocol: ws }
  }
  @flow {
    on StrokeEvent from Client {
      merge(Canvas.state, event)
        -> validate(Canvas.state)
        -> broadcast(Sync, Canvas.state)
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const chain = result.program.system.flow?.transitions[0].chain;
      expect(chain).toHaveLength(3);
      expect(chain![0].outputType).toBeUndefined();
      expect(chain![1].outputType).toBeUndefined();
      expect(chain![2].outputType).toBeUndefined();
    });

    it('parses typed arrow at end of chain', () => {
      const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Processor { accepts: [Input] emits: [Output] }
  }
  @flow {
    on Input from Client {
      process(Processor, data)
        -> Output
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const chain = result.program.system.flow?.transitions[0].chain;
      expect(chain).toHaveLength(1);
      expect(chain![0].action).toBe('process');
      expect(chain![0].outputType).toBe('Output');
    });
  });

  describe('@impl', () => {
    it('parses an impl block with target', () => {
      const source = `
system App {
  @future {
    guarantee g1 {
      description: "test"
    }
  }
  @impl(target: typescript) {
    // some code
    const x = 1
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.impls).toHaveLength(1);
      expect(result.program.system.impls[0].target).toBe('typescript');
      expect(result.program.system.impls[0].code.length).toBeGreaterThan(0);
    });

    it('parses multi-file @impl with file blocks', () => {
      const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @impl(target: typescript) {
    file "src/index.ts" {
      console.log('hello');
    }
    file "src/utils.ts" {
      export function add(a, b) { return a + b; }
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const impl = result.program.system.impls[0];
      expect(impl.files).toHaveLength(2);
      expect(impl.files[0].path).toBe('src/index.ts');
      expect(impl.files[0].code).toContain("console.log('hello')");
      expect(impl.files[1].path).toBe('src/utils.ts');
      expect(impl.files[1].code).toContain('export function add');
      expect(impl.code).toBe('');
    });

    it('single-file @impl has empty files array', () => {
      const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @impl(target: typescript) {
    const x = 1;
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const impl = result.program.system.impls[0];
      expect(impl.files).toHaveLength(0);
      expect(impl.code).toContain('const x = 1');
    });

    it('parses file blocks with nested braces in code', () => {
      const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @impl(target: javascript) {
    file "src/app.js" {
      function greet(name) {
        if (name) {
          return 'Hello ' + name;
        }
        return 'Hello world';
      }
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.impls[0].files).toHaveLength(1);
      expect(result.program.system.impls[0].files[0].code).toContain('function greet');
      expect(result.program.system.impls[0].files[0].code).toContain("return 'Hello world'");
    });

    it('parses multiple impl blocks', () => {
      const source = `
system App {
  @future {
    guarantee g1 {
      description: "test"
    }
  }
  @impl(target: typescript) {
    const x = 1
  }
  @impl(target: python) {
    x = 1
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.impls).toHaveLength(2);
      expect(result.program.system.impls[0].target).toBe('typescript');
      expect(result.program.system.impls[1].target).toBe('python');
    });
  });

  describe('annotations', () => {
    it('parses @delta inside a guarantee', () => {
      const source = `
system App {
  @future {
    guarantee speed {
      constraint: latency < 200ms
      @delta("2026-04-09: was 500ms, tightened to 200ms")
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const g = result.program.system.future?.guarantees[0];
      expect(g?.annotations).toHaveLength(1);
      expect(g?.annotations[0].type).toBe('DeltaAnnotation');
      expect((g?.annotations[0] as DeltaAnnotation).text).toContain('was 500ms');
    });

    it('parses @history inside a guarantee', () => {
      const source = `
system App {
  @future {
    guarantee speed {
      constraint: latency < 200ms
      @history("Considered 500ms but user research showed 250ms threshold")
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const g = result.program.system.future?.guarantees[0];
      expect(g?.annotations).toHaveLength(1);
      expect(g?.annotations[0].type).toBe('HistoryAnnotation');
    });
  });

  describe('partial programs', () => {
    it('parses a program with only @future', () => {
      const source = `
system MinimalApp {
  @future {
    guarantee works {
      description: "it works"
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.future).not.toBeNull();
      expect(result.program.system.shape).toBeNull();
      expect(result.program.system.flow).toBeNull();
      expect(result.program.system.impls).toHaveLength(0);
    });
  });

  describe('@header', () => {
    it('parses a header with summary and optional fields', () => {
      const source = `
system MyApp {
  @header {
    summary: "Agentic todo app with CRDT sync"
    owner: "jordan"
    status: "active"
    since: "2026-04-19"
    tags: [productivity, crdt]
  }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const header = result.program.system.header;
      expect(header).not.toBeNull();
      expect(header?.properties['summary']).toEqual({
        kind: 'string',
        value: 'Agentic todo app with CRDT sync',
      });
      expect(header?.properties['owner']).toEqual({ kind: 'string', value: 'jordan' });
      expect(header?.properties['tags']).toEqual({
        kind: 'array',
        items: ['productivity', 'crdt'],
      });
    });

    it('@header is optional — absent when not declared', () => {
      const source = `
system MyApp {
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.header).toBeNull();
    });

    it('@header can appear in any order relative to other blocks', () => {
      const source = `
system MyApp {
  @future {
    guarantee works { description: "it works" }
  }
  @header {
    summary: "Declared after future"
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.header).not.toBeNull();
      expect(result.program.system.future).not.toBeNull();
    });
  });

  describe('@extension (Tier-2)', () => {
    it('parses an extension declaration with schema block', () => {
      const source = `
system MyApp {
  @extension "logistics.stellar" version "0.1" {
    description: "Interstellar cargo routing vocabulary"
    schema: {
      fleet: required
      jumproute: optional
    }
  }
  @future {
    guarantee delivery { description: "cargo arrives on time" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.extensions).toHaveLength(1);
      const ext = result.program.system.extensions[0];
      expect(ext.name).toBe('logistics.stellar');
      expect(ext.version).toBe('0.1');
      expect(ext.properties['description']).toEqual({
        kind: 'string',
        value: 'Interstellar cargo routing vocabulary',
      });
      expect(ext.schema['fleet']).toEqual({ kind: 'raw', value: 'required' });
    });

    it('parses multiple extension declarations', () => {
      const source = `
system MyApp {
  @extension "logistics.stellar" version "0.1" {}
  @extension "logistics.customs" version "1.0" {}
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.extensions).toHaveLength(2);
      expect(result.program.system.extensions.map(e => e.name)).toEqual([
        'logistics.stellar',
        'logistics.customs',
      ]);
    });
  });

  describe('@import (v0.3 multi-.retro composition)', () => {
    it('parses a single @import declaration with alias', () => {
      const source = `
system MyApp {
  @import "./auth.retro" as Auth
  @future {
    guarantee works { description: "ok" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.imports).toHaveLength(1);
      expect(result.program.system.imports[0].path).toBe('./auth.retro');
      expect(result.program.system.imports[0].alias).toBe('Auth');
    });

    it('parses multiple @import declarations preserving order', () => {
      const source = `
system MyApp {
  @import "./auth.retro" as Auth
  @import "./billing.retro" as Billing
  @import "../shared/logging.retro" as Log
  @future {
    guarantee works { description: "ok" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const imports = result.program.system.imports;
      expect(imports).toHaveLength(3);
      expect(imports.map(i => i.alias)).toEqual(['Auth', 'Billing', 'Log']);
      expect(imports.map(i => i.path)).toEqual([
        './auth.retro',
        './billing.retro',
        '../shared/logging.retro',
      ]);
    });

    it('@import with no `as` alias is a parse error', () => {
      const source = `
system MyApp {
  @import "./auth.retro"
  @future {
    guarantee works { description: "ok" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(false);
    });

    it('@import with non-string path is a parse error', () => {
      const source = `
system MyApp {
  @import bareword as Auth
  @future {
    guarantee works { description: "ok" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(false);
    });

    it('@import does not interfere with @extension declarations', () => {
      const source = `
system MyApp {
  @import "./auth.retro" as Auth
  @extension "vendor.thing" version "0.1" {}
  @future {
    guarantee works { description: "ok" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.imports).toHaveLength(1);
      expect(result.program.system.extensions).toHaveLength(1);
    });

    it('absent @imports default to empty array', () => {
      const source = `
system MyApp {
  @future {
    guarantee works { description: "ok" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.imports).toEqual([]);
    });
  });

  describe('unknown blocks (Tier-1 passthrough)', () => {
    it('accepts an unrecognised @block without erroring', () => {
      const source = `
system MyApp {
  @fleet {
    ship_class: heavy_freighter
    base_port: "Sol-Gateway-3"
  }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.unknown).toHaveLength(1);
      expect(result.program.system.unknown[0].name).toBe('fleet');
      expect(result.program.system.unknown[0].body).toContain('heavy_freighter');
    });

    it('preserves multiple unknown blocks', () => {
      const source = `
system MyApp {
  @fleet { ship_class: heavy_freighter }
  @jumproute { origin: "Sol" }
  @faction { stance: neutral }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.unknown.map(u => u.name)).toEqual([
        'fleet',
        'jumproute',
        'faction',
      ]);
    });

    it('handles nested braces inside unknown block body', () => {
      const source = `
system MyApp {
  @fleet {
    roster: { flagship: "Aurora", escort: "Vanguard" }
  }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.program.system.unknown).toHaveLength(1);
      const body = result.program.system.unknown[0].body;
      expect(body).toContain('flagship: "Aurora"');
      expect(body).toContain('escort: "Vanguard"');
    });
  });

  describe('error handling', () => {
    it('returns error for missing system keyword', () => {
      const result = parse('foo bar');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('returns error for missing system name', () => {
      const result = parse('system {');
      expect(result.ok).toBe(false);
    });

    it('gives an explanatory error for bare lowercase identifier after -> in @flow', () => {
      const source = `
system App {
  @future { guarantee works { description: "ok" } }
  @shape { module Thing { state: ok } }
  @flow {
    on Event from Client {
      first(Thing.state)
        -> second
    }
  }
}`;
      const result = parse(source);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      const msg = result.errors[0].message;
      expect(msg).toMatch(/After '->'/);
      expect(msg).toMatch(/PascalCase/);
      expect(msg).toMatch(/second\(args\)/);
    });
  });
});

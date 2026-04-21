import { describe, it, expect } from 'vitest';
import { parse } from '@retro/parser';
import { validateStructural } from '../src/structural.js';

function validate(source: string) {
  const result = parse(source);
  if (!result.ok) throw new Error('Parse failed: ' + result.errors[0].message);
  return validateStructural(result.program);
}

describe('Structural Validator', () => {
  const VALID_BASE = `
system App {
  @future {
    guarantee speed {
      description: "fast"
      constraint: latency < 200ms
    }
  }
  @shape {
    module Server {
      accepts: [Request]
      emits: [Response]
    }
  }
}`;

  it('passes a valid program', () => {
    const results = validate(VALID_BASE);
    const errors = results.filter(r => r.severity === 'error');
    expect(errors).toHaveLength(0);
  });

  it('S004: flags zero active versions', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Sync {
      @version("a", dormant, reason: "nope") { protocol: ws }
      @version("b", dormant, reason: "also nope") { protocol: sse }
    }
  }
}`;
    const results = validate(source);
    expect(results.some(r => r.code === 'S004')).toBe(true);
  });

  it('S004: flags multiple active versions', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Sync {
      @version("a", active) { protocol: ws }
      @version("b", active) { protocol: sse }
    }
  }
}`;
    const results = validate(source);
    expect(results.some(r => r.code === 'S004')).toBe(true);
  });

  it('S005: flags dormant version without reason', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Sync {
      @version("a", active) { protocol: ws }
      @version("b", dormant) { protocol: sse }
    }
  }
}`;
    const results = validate(source);
    expect(results.some(r => r.code === 'S005')).toBe(true);
  });

  it('S007: warns on orphan @future guarantee', () => {
    const source = `
system App {
  @future {
    guarantee speed { description: "fast" }
    guarantee safety { description: "safe" }
  }
  @shape {
    module Server {
      accepts: [Request]
    }
  }
}`;
    const results = validate(source);
    // S007 is a warning — orphan guarantees with no @shape reference
    const s007 = results.filter(r => r.code === 'S007');
    // With no explicit mapping, both are warnings
    expect(s007.length).toBeGreaterThanOrEqual(1);
  });

  it('S010: flags non-contiguous levels', () => {
    // @flow without @shape
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @flow {
    on Event from Source {
      handle(event)
    }
  }
}`;
    const results = validate(source);
    expect(results.some(r => r.code === 'S010')).toBe(true);
  });

  it('passes a future-only program', () => {
    const source = `
system App {
  @future {
    guarantee works { description: "it works" }
  }
}`;
    const results = validate(source);
    const errors = results.filter(r => r.severity === 'error');
    expect(errors).toHaveLength(0);
  });

  it('S007: passes when serves: explicitly maps guarantees', () => {
    const source = `
system App {
  @future {
    guarantee speed { description: "fast" }
    guarantee safety { description: "safe" }
  }
  @shape {
    module Server {
      serves: [speed, safety]
      accepts: [Request]
      emits: [Response]
    }
  }
}`;
    const results = validate(source);
    const s007 = results.filter(r => r.code === 'S007');
    expect(s007).toHaveLength(0);
  });

  it('S007: warns when serves: is used but a guarantee is unmapped', () => {
    const source = `
system App {
  @future {
    guarantee speed { description: "fast" }
    guarantee safety { description: "safe" }
  }
  @shape {
    module Server {
      serves: [speed]
      accepts: [Request]
    }
  }
}`;
    const results = validate(source);
    const s007 = results.filter(r => r.code === 'S007');
    expect(s007).toHaveLength(1);
    expect(s007[0].target).toBe('safety');
  });

  it('S007: falls back to name matching when no serves: present', () => {
    const source = `
system App {
  @future {
    guarantee speed { description: "fast" }
  }
  @shape {
    module SpeedHandler {
      accepts: [Request]
    }
  }
}`;
    const results = validate(source);
    const s007 = results.filter(r => r.code === 'S007');
    expect(s007).toHaveLength(0);
  });

  it('S011: flags serves: entry that does not match any guarantee', () => {
    const source = `
system App {
  @future {
    guarantee speed { description: "fast" }
  }
  @shape {
    module Server {
      serves: [speed, delivry]
      accepts: [Request]
    }
  }
}`;
    const results = validate(source);
    const s011 = results.filter(r => r.code === 'S011');
    expect(s011).toHaveLength(1);
    expect(s011[0].message).toContain('delivry');
  });

  it('S012: passes when typed arrow matches emits/accepts', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Producer {
      serves: [g1]
      accepts: [Input]
      emits: [DataPacket]
    }
    module Consumer {
      accepts: [DataPacket]
      emits: [Output]
    }
  }
  @flow {
    on Input from Client {
      produce(Producer, data)
        -> DataPacket
        -> consume(Consumer, packet)
    }
  }
}`;
    const results = validate(source);
    const s012 = results.filter(r => r.code === 'S012');
    expect(s012).toHaveLength(0);
  });

  it('S012: warns when typed arrow type not in upstream emits', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Producer {
      serves: [g1]
      accepts: [Input]
      emits: [SomethingElse]
    }
    module Consumer {
      accepts: [DataPacket]
      emits: [Output]
    }
  }
  @flow {
    on Input from Client {
      produce(Producer, data)
        -> DataPacket
        -> consume(Consumer, packet)
    }
  }
}`;
    const results = validate(source);
    const s012 = results.filter(r => r.code === 'S012');
    expect(s012).toHaveLength(1);
    expect(s012[0].message).toContain('DataPacket');
    expect(s012[0].message).toContain('Producer');
  });

  it('S013: flags duplicate file paths in multi-file @impl', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @impl(target: typescript) {
    file "src/index.ts" {
      console.log('a');
    }
    file "src/index.ts" {
      console.log('b');
    }
  }
}`;
    const results = validate(source);
    const s013 = results.filter(r => r.code === 'S013');
    expect(s013).toHaveLength(1);
    expect(s013[0].message).toContain('src/index.ts');
  });

  it('S013: passes with unique file paths', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @impl(target: typescript) {
    file "src/index.ts" {
      console.log('a');
    }
    file "src/utils.ts" {
      console.log('b');
    }
  }
}`;
    const results = validate(source);
    const s013 = results.filter(r => r.code === 'S013');
    expect(s013).toHaveLength(0);
  });

  it('S012: skips check when modules lack accepts/emits', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module Producer {
      serves: [g1]
      state: buffer
    }
    module Consumer {
      state: sink
    }
  }
  @flow {
    on Event from Client {
      produce(Producer, data)
        -> DataPacket
        -> consume(Consumer, packet)
    }
  }
}`;
    const results = validate(source);
    const s012 = results.filter(r => r.code === 'S012');
    expect(s012).toHaveLength(0);
  });

  describe('S014 @header summary', () => {
    it('passes when @header has a non-empty summary', () => {
      const source = `
system App {
  @header {
    summary: "A system that does things"
    owner: "jordan"
  }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const results = validate(source);
      expect(results.some(r => r.code === 'S014')).toBe(false);
    });

    it('flags @header with missing summary', () => {
      const source = `
system App {
  @header {
    owner: "jordan"
  }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const results = validate(source);
      expect(results.some(r => r.code === 'S014' && r.severity === 'error')).toBe(true);
    });

    it('flags @header with empty-string summary', () => {
      const source = `
system App {
  @header {
    summary: ""
  }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const results = validate(source);
      expect(results.some(r => r.code === 'S014' && r.severity === 'error')).toBe(true);
    });

    it('@header is optional — no error when absent', () => {
      const source = `
system App {
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const results = validate(source);
      expect(results.some(r => r.code === 'S014')).toBe(false);
    });
  });

  describe('extensibility — unknown blocks and @extension', () => {
    it('unknown blocks surface as info, not error or warning', () => {
      const source = `
system App {
  @fleet {
    ship_class: heavy_freighter
  }
  @jumproute {
    origin: "Sol-Gateway-3"
  }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const results = validate(source);
      expect(results.some(r => r.severity === 'error')).toBe(false);
      const infos = results.filter(r => r.severity === 'info' && r.code === 'E001');
      expect(infos).toHaveLength(2);
      expect(infos.map(i => i.target)).toContain('fleet');
      expect(infos.map(i => i.target)).toContain('jumproute');
    });

    it('@extension declarations do not error when well-formed', () => {
      const source = `
system App {
  @extension "logistics.stellar" version "0.1" {
    description: "Generative rule laws"
  }
  @future {
    guarantee works { description: "it works" }
  }
}`;
      const results = validate(source);
      const errors = results.filter(r => r.severity === 'error');
      expect(errors).toHaveLength(0);
    });
  });
});

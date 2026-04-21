import { describe, it, expect } from 'vitest';
import { parse } from '@retro/parser';
import { generateSemanticPrompts } from '../src/semantic.js';

describe('Semantic Prompt Generator', () => {
  it('generates future->shape check prompts', () => {
    const source = `
system App {
  @future {
    guarantee speed {
      description: "fast responses"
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
    const result = parse(source);
    if (!result.ok) throw new Error('Parse failed');
    const prompts = generateSemanticPrompts(result.program);
    expect(prompts.length).toBeGreaterThan(0);
    const futureToShape = prompts.find(p => p.upperLevel === '@future' && p.lowerLevel === '@shape');
    expect(futureToShape).toBeDefined();
    expect(futureToShape?.prompt).toContain('speed');
    expect(futureToShape?.prompt).toContain('Server');
    expect(futureToShape?.prompt).toContain('PASS');
  });

  it('generates skip-level future->impl check', () => {
    const source = `
system App {
  @future {
    guarantee speed {
      description: "fast"
      constraint: latency < 200ms
    }
  }
  @impl(target: typescript) {
    const x = 1
  }
}`;
    const result = parse(source);
    if (!result.ok) throw new Error('Parse failed');
    const prompts = generateSemanticPrompts(result.program);
    const futureToImpl = prompts.find(p => p.upperLevel === '@future' && p.lowerLevel === '@impl(typescript)');
    expect(futureToImpl).toBeDefined();
  });

  it('returns empty for future-only programs', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
}`;
    const result = parse(source);
    if (!result.ok) throw new Error('Parse failed');
    const prompts = generateSemanticPrompts(result.program);
    expect(prompts).toHaveLength(0);
  });

  it('generates adversarial prompts, not confirmatory', () => {
    const source = `
system App {
  @future {
    guarantee speed {
      description: "fast"
      constraint: latency < 200ms
    }
  }
  @shape {
    module Server {
      serves: [speed]
      accepts: [Request]
      emits: [Response]
    }
  }
}`;
    const result = parse(source);
    if (!result.ok) throw new Error('Parse failed');
    const prompts = generateSemanticPrompts(result.program);

    expect(prompts.length).toBeGreaterThan(0);
    const prompt = prompts[0].prompt;
    // Must NOT be confirmatory
    expect(prompt).not.toContain('Does the');
    // Must contain adversarial framing
    expect(prompt).toContain('critical reviewer');
    expect(prompt).toContain('weakness');
  });

  it('includes outputType in serialized @flow', () => {
    const source = `
system App {
  @future {
    guarantee g1 { description: "test" }
  }
  @shape {
    module A { accepts: [Input] emits: [Data] }
    module B { accepts: [Data] }
  }
  @flow {
    on Input from Client {
      process(A, input)
        -> Data
        -> consume(B, data)
    }
  }
}`;
    const result = parse(source);
    if (!result.ok) throw new Error('Parse failed');
    const prompts = generateSemanticPrompts(result.program);

    const flowPrompt = prompts.find(p => p.upperLevel === '@shape');
    expect(flowPrompt).toBeDefined();
    expect(flowPrompt!.lowerContent).toContain('-> Data ->');
  });
});

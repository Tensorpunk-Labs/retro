import { Command } from 'commander';
import { readFileSync } from 'node:fs';
import chalk from 'chalk';
import { parse } from '@retro/parser';
import type { Annotation } from '@retro/parser';

export function deltaCommand(): Command {
  return new Command('delta')
    .description('Show change history (@delta and @history annotations)')
    .argument('<file>', 'Path to .retro file')
    .action((file: string) => {
      let source: string;
      try {
        source = readFileSync(file, 'utf-8');
      } catch {
        console.error(chalk.red(`Cannot read file: ${file}`));
        process.exit(1);
      }

      const result = parse(source);
      if (!result.ok) {
        console.error(chalk.red('PARSE ERROR'));
        process.exit(1);
      }

      const deltas: { context: string; text: string; line: number }[] = [];
      const sys = result.program.system;

      // Collect from @future
      if (sys.future) {
        for (const g of sys.future.guarantees) {
          collectAnnotations(g.annotations, `@future:${g.name}`, deltas);
        }
        for (const b of sys.future.behaviors) {
          collectAnnotations(b.annotations, `@future:${b.name}`, deltas);
        }
      }

      // Collect from @shape
      if (sys.shape) {
        for (const m of sys.shape.modules) {
          collectAnnotations(m.annotations, `@shape:${m.name}`, deltas);
        }
      }

      // Collect from @flow
      if (sys.flow) {
        for (const t of sys.flow.transitions) {
          collectAnnotations(t.annotations, `@flow:${t.event}`, deltas);
        }
      }

      if (deltas.length === 0) {
        console.log(chalk.dim('No @delta or @history annotations found.'));
        return;
      }

      console.log(chalk.bold(`${deltas.length} change annotation${deltas.length !== 1 ? 's' : ''}:\n`));
      for (const d of deltas) {
        console.log(`  ${chalk.cyan(d.context)} ${chalk.dim(`(line ${d.line})`)}`);
        console.log(`  ${d.text}\n`);
      }
    });
}

function collectAnnotations(
  annotations: Annotation[],
  context: string,
  out: { context: string; text: string; line: number }[]
): void {
  for (const a of annotations) {
    out.push({ context, text: a.text, line: a.location.line });
  }
}

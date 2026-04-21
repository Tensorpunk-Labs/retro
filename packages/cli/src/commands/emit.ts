import { Command } from 'commander';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';
import { parse } from '@retro/parser';

/** Remove common leading whitespace from all lines (like Python textwrap.dedent).
 *  Handles the case where extractRawFromBrace's .trim() already stripped the
 *  first line's indent — computes min from lines that actually have indent. */
function dedent(text: string): string {
  const lines = text.split('\n');
  // Find lines with content that start with whitespace
  const indented = lines.filter(l => l.trim().length > 0 && l.match(/^\s/));
  if (indented.length === 0) return text;
  const minIndent = Math.min(...indented.map(l => l.match(/^(\s*)/)![1].length));
  if (minIndent === 0) return text;
  return lines.map(l => l.startsWith(' ') || l.startsWith('\t') ? l.slice(minIndent) : l).join('\n');
}

export function emitCommand(): Command {
  return new Command('emit')
    .description('Extract @impl code into real project files')
    .argument('<file>', 'Path to .retro file')
    .requiredOption('--out <dir>', 'Output directory')
    .option('--target <lang>', 'Emit only this target language')
    .action((file: string, opts: { out: string; target?: string }) => {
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

      const impls = result.program.system.impls.filter(
        i => !opts.target || i.target === opts.target
      );

      if (impls.length === 0) {
        console.log(chalk.yellow('No @impl blocks found' + (opts.target ? ` for target '${opts.target}'` : '')));
        return;
      }

      const outDir = path.resolve(opts.out);
      mkdirSync(outDir, { recursive: true });

      const systemName = result.program.system.name.toLowerCase();
      const extensions: Record<string, string> = {
        typescript: 'ts',
        javascript: 'js',
        python: 'py',
        cpp: 'cpp',
        rust: 'rs',
        go: 'go',
      };

      for (const impl of impls) {
        // Multi-file mode: impl block contains file declarations
        if (impl.files.length > 0) {
          for (const file of impl.files) {
            const filepath = path.join(outDir, file.path);
            mkdirSync(path.dirname(filepath), { recursive: true });
            writeFileSync(filepath, dedent(file.code) + '\n', 'utf-8');
            console.log(chalk.green(`  ${filepath}`));
          }
          continue;
        }

        // Single-file mode: existing behavior
        const ext = extensions[impl.target] ?? impl.target;
        let code = '';

        if (impl.versions.length > 0) {
          const active = impl.versions.find(v => v.status === 'active');
          if (active) {
            code = active.code;
          } else {
            console.log(chalk.yellow(`@impl(${impl.target}) has no active version \u2014 skipping`));
            continue;
          }
        } else {
          code = impl.code;
        }

        if (!code.trim()) {
          console.log(chalk.yellow(`@impl(${impl.target}) is empty \u2014 skipping`));
          continue;
        }

        const filename = `${systemName}.${ext}`;
        const filepath = path.join(outDir, filename);
        writeFileSync(filepath, code + '\n', 'utf-8');
        console.log(chalk.green(`  ${filepath}`));
      }

      console.log(chalk.dim(`\nEmitted from ${file}. The .retro file remains the source of truth.`));
    });
}

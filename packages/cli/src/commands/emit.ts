import { Command } from 'commander';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';
import { parse } from '@retro/parser';
import type { RetroProgram } from '@retro/parser';
import { loadProgram } from '@retro/loader';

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
    .description('Extract @impl code into real project files (walks @import graph)')
    .argument('<file>', 'Path to .retro file')
    .requiredOption('--out <dir>', 'Output directory')
    .option('--target <lang>', 'Emit only this target language')
    .option('--no-imports', 'Emit only the named file, ignore @import graph')
    .action((file: string, opts: { out: string; target?: string; imports?: boolean }) => {
      const useImports = opts.imports !== false;
      const outDir = path.resolve(opts.out);
      mkdirSync(outDir, { recursive: true });

      // Collect every program we should emit from. Single-file path bypasses
      // the loader; linked path walks the import graph and emits per-system.
      const programs: { program: RetroProgram; sourcePath: string }[] = [];
      if (useImports) {
        const loaded = loadProgram(file);
        if (!loaded.ok) {
          console.error(chalk.red('LOAD ERROR:'));
          for (const err of loaded.errors) {
            console.error(chalk.red(`  [${err.code}] ${err.message}`));
          }
          process.exit(1);
        }
        for (const [p, prog] of loaded.program.modulesByPath) {
          programs.push({ program: prog, sourcePath: p });
        }
      } else {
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
        programs.push({ program: result.program, sourcePath: path.resolve(file) });
      }

      let totalEmitted = 0;
      for (const { program, sourcePath } of programs) {
        const emitted = emitProgram(program, outDir, opts.target);
        totalEmitted += emitted;
        if (programs.length > 1 && emitted === 0) {
          console.log(chalk.dim(`  (no @impl in ${path.basename(sourcePath)})`));
        }
      }

      if (totalEmitted === 0) {
        console.log(chalk.yellow('No @impl blocks found' + (opts.target ? ` for target '${opts.target}'` : '')));
        return;
      }

      console.log(chalk.dim(`\nEmitted ${totalEmitted} file${totalEmitted !== 1 ? 's' : ''} from ${file}. The .retro file remains the source of truth.`));
    });
}

function emitProgram(program: RetroProgram, outDir: string, targetFilter: string | undefined): number {
  const impls = program.system.impls.filter(
    i => !targetFilter || i.target === targetFilter
  );
  if (impls.length === 0) return 0;

  const systemName = program.system.name.toLowerCase();
  const extensions: Record<string, string> = {
    typescript: 'ts',
    javascript: 'js',
    python: 'py',
    cpp: 'cpp',
    rust: 'rs',
    go: 'go',
  };

  let count = 0;
  for (const impl of impls) {
    if (impl.files.length > 0) {
      for (const file of impl.files) {
        const filepath = path.join(outDir, file.path);
        mkdirSync(path.dirname(filepath), { recursive: true });
        writeFileSync(filepath, dedent(file.code) + '\n', 'utf-8');
        console.log(chalk.green(`  ${filepath}`));
        count++;
      }
      continue;
    }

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
    count++;
  }
  return count;
}

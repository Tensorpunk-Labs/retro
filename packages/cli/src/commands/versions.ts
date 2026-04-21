import { Command } from 'commander';
import { readFileSync } from 'node:fs';
import chalk from 'chalk';
import { parse } from '@retro/parser';

export function versionsCommand(): Command {
  return new Command('versions')
    .description('List all @version blocks and their status')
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

      const sys = result.program.system;
      let found = false;

      // @shape versions
      if (sys.shape) {
        for (const mod of sys.shape.modules) {
          if (mod.versions.length > 0) {
            found = true;
            console.log(chalk.bold(`\n@shape:${mod.name}`));
            for (const ver of mod.versions) {
              const statusStr = ver.status === 'active'
                ? chalk.green('active')
                : chalk.dim('dormant');
              console.log(`  "${ver.name}" [${statusStr}]`);
              if (ver.reason) console.log(`    reason: ${chalk.dim(ver.reason)}`);
              for (const [key, val] of Object.entries(ver.properties)) {
                const display = val.kind === 'array' ? val.items.join(', ') : val.value ?? '';
                console.log(`    ${key}: ${display}`);
              }
            }
          }
        }
      }

      // @impl versions
      for (const impl of sys.impls) {
        if (impl.versions.length > 0) {
          found = true;
          console.log(chalk.bold(`\n@impl(${impl.target})`));
          for (const ver of impl.versions) {
            const statusStr = ver.status === 'active'
              ? chalk.green('active')
              : chalk.dim('dormant');
            console.log(`  "${ver.name}" [${statusStr}]`);
            if (ver.reason) console.log(`    reason: ${chalk.dim(ver.reason)}`);
            if (ver.code.trim()) console.log(`    ${chalk.dim(`${ver.code.split('\n').length} lines of code`)}`);
          }
        }
      }

      if (!found) {
        console.log(chalk.dim('No @version blocks found.'));
      }
    });
}

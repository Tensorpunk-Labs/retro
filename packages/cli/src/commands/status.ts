import { Command } from 'commander';
import { readFileSync } from 'node:fs';
import chalk from 'chalk';
import { parse } from '@retro/parser';
import { validateStructural } from '@retro/validator';
import { formatStatus } from '../format.js';

export function statusCommand(): Command {
  return new Command('status')
    .description('Show the current state of a .retro program')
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
        console.error(chalk.red('PARSE ERROR:'));
        for (const err of result.errors) {
          console.error(chalk.red(`  line ${err.line}:${err.column} \u2014 ${err.message}`));
        }
        process.exit(1);
      }

      const sys = result.program.system;
      const structuralResults = validateStructural(result.program);
      const errors = structuralResults.filter(r => r.severity === 'error');
      const warnings = structuralResults.filter(r => r.severity === 'warning');

      // Count version blocks across modules
      let versionCount = 0;
      if (sys.shape) {
        for (const mod of sys.shape.modules) {
          versionCount += mod.versions.length;
        }
      }

      const headerSummaryProp = sys.header?.properties['summary'];
      const headerSummary =
        headerSummaryProp && headerSummaryProp.kind === 'string' ? headerSummaryProp.value : null;

      console.log(formatStatus({
        name: sys.name,
        header: {
          present: sys.header !== null,
          summary: headerSummary,
          fields: sys.header ? Object.keys(sys.header.properties) : [],
        },
        future: {
          complete: sys.future !== null,
          guarantees: sys.future?.guarantees.length ?? 0,
          behaviors: sys.future?.behaviors.length ?? 0,
        },
        shape: {
          complete: sys.shape !== null,
          modules: sys.shape?.modules.length ?? 0,
          versions: versionCount,
        },
        flow: {
          complete: sys.flow !== null,
          transitions: sys.flow?.transitions.length ?? 0,
        },
        impls: sys.impls.map(i => ({
          target: i.target,
          hasCode: i.code.trim().length > 0 || i.versions.some(v => v.code.trim().length > 0) || i.files.length > 0,
          fileCount: i.files.length,
        })),
        extensions: sys.extensions.map(e => ({ name: e.name, version: e.version })),
        imports: sys.imports.map(i => ({ alias: i.alias, path: i.path })),
        unknownBlocks: sys.unknown.map(u => u.name),
        structural: { errors: errors.length, warnings: warnings.length },
      }));
    });
}

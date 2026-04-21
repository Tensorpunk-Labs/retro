import { Command } from 'commander';
import { readFileSync } from 'node:fs';
import chalk from 'chalk';
import { parse } from '@retro/parser';
import { validateStructural, generateSemanticPrompts } from '@retro/validator';
import { formatValidationResults, formatSemanticPrompt } from '../format.js';

export function validateCommand(): Command {
  return new Command('validate')
    .description('Validate a .retro file (structural + semantic prompts)')
    .argument('<file>', 'Path to .retro file')
    .option('--structural-only', 'Run only structural checks (no semantic prompts)')
    .option('--level <level>', 'Validate specific level (@future, @shape, @flow, @impl)')
    .action((file: string, opts: { structuralOnly?: boolean; level?: string }) => {
      let source: string;
      try {
        source = readFileSync(file, 'utf-8');
      } catch {
        console.error(chalk.red(`Cannot read file: ${file}`));
        process.exit(1);
      }

      // Parse
      const result = parse(source);
      if (!result.ok) {
        console.error(chalk.red('PARSE ERROR:'));
        for (const err of result.errors) {
          console.error(chalk.red(`  line ${err.line}:${err.column} \u2014 ${err.message}`));
        }
        process.exit(1);
      }

      // Structural validation
      const structuralResults = validateStructural(result.program);
      console.log(formatValidationResults(structuralResults));

      const errors = structuralResults.filter(r => r.severity === 'error');
      if (errors.length > 0) {
        console.log(chalk.red('Structural errors must be fixed before semantic checking.'));
        process.exit(1);
      }

      // Semantic prompts
      if (!opts.structuralOnly) {
        const prompts = generateSemanticPrompts(result.program);
        if (prompts.length === 0) {
          console.log(chalk.dim('No semantic checks needed (single level only).'));
        } else {
          console.log(chalk.bold(`\n${prompts.length} semantic check${prompts.length !== 1 ? 's' : ''} to evaluate:\n`));
          for (const pair of prompts) {
            console.log(formatSemanticPrompt(pair));
          }
          console.log(chalk.dim('Copy each prompt to your LLM for evaluation, or use retro validate --structural-only to skip.'));
        }
      }
    });
}

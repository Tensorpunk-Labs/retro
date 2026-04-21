import { Command } from 'commander';
import { readFileSync } from 'node:fs';
import chalk from 'chalk';
import { parse } from '@retro/parser';
import { loadProgram } from '@retro/loader';
import { validateStructural, validateLinked, generateSemanticPrompts } from '@retro/validator';
import { formatValidationResults, formatSemanticPrompt } from '../format.js';

export function validateCommand(): Command {
  return new Command('validate')
    .description('Validate a .retro file (structural + semantic prompts; walks @import graph)')
    .argument('<file>', 'Path to .retro file')
    .option('--structural-only', 'Run only structural checks (no semantic prompts)')
    .option('--level <level>', 'Validate specific level (@future, @shape, @flow, @impl)')
    .option('--no-imports', 'Skip @import graph; validate only the named file')
    .action((file: string, opts: { structuralOnly?: boolean; level?: string; imports?: boolean }) => {
      // Decide single-file vs linked validation. Linked is the default; the
      // --no-imports escape hatch is for tooling that explicitly wants to
      // validate one .retro in isolation (or for a quick sanity check on
      // a sub-file before the root is wired up).
      const useImports = opts.imports !== false;

      if (!useImports) {
        runSingleFile(file, opts);
        return;
      }

      // Linked validation walks @import. The loader does its own parse,
      // so a single-file program with no @import statements still works
      // (it just loads one module and returns).
      const loaded = loadProgram(file);
      if (!loaded.ok) {
        console.error(chalk.red('LOAD ERROR:'));
        for (const err of loaded.errors) {
          console.error(chalk.red(`  [${err.code}] ${err.message}`));
          if (err.parseErrors) {
            for (const pe of err.parseErrors) {
              console.error(chalk.red(`    line ${pe.line}:${pe.column} \u2014 ${pe.message}`));
            }
          }
        }
        process.exit(1);
      }

      const linked = loaded.program;
      const moduleCount = linked.modulesByPath.size;
      if (moduleCount > 1) {
        console.log(chalk.dim(`Loaded ${moduleCount} modules via @import graph.\n`));
      }

      const results = validateLinked(linked);
      console.log(formatValidationResults(results));

      const errors = results.filter(r => r.severity === 'error');
      if (errors.length > 0) {
        console.log(chalk.red('Structural errors must be fixed before semantic checking.'));
        process.exit(1);
      }

      if (!opts.structuralOnly) {
        // Semantic prompts only run on the root program for now. Cross-file
        // semantic prompts are a follow-up.
        const prompts = generateSemanticPrompts(linked.root);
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

function runSingleFile(file: string, opts: { structuralOnly?: boolean; level?: string }): void {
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

  const structuralResults = validateStructural(result.program);
  console.log(formatValidationResults(structuralResults));

  const errors = structuralResults.filter(r => r.severity === 'error');
  if (errors.length > 0) {
    console.log(chalk.red('Structural errors must be fixed before semantic checking.'));
    process.exit(1);
  }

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
}

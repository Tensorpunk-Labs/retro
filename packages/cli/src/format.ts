import chalk from 'chalk';
import type { ValidationResult, SemanticCheckPair } from '@retro/validator';

export function formatValidationResults(results: ValidationResult[]): string {
  const errors = results.filter(r => r.severity === 'error');
  const warnings = results.filter(r => r.severity === 'warning');
  const infos = results.filter(r => r.severity === 'info');

  if (errors.length === 0 && warnings.length === 0 && infos.length === 0) {
    return chalk.green('STRUCTURAL CHECK: 0 errors, 0 warnings\n');
  }

  const lines: string[] = [];
  const extraParts: string[] = [];
  if (infos.length > 0) extraParts.push(`${infos.length} info`);

  const summary = `STRUCTURAL CHECK: ${errors.length} error${errors.length !== 1 ? 's' : ''}, ${warnings.length} warning${warnings.length !== 1 ? 's' : ''}${extraParts.length > 0 ? ', ' + extraParts.join(', ') : ''}`;
  if (errors.length > 0) lines.push(chalk.red(summary));
  else if (warnings.length > 0) lines.push(chalk.yellow(summary));
  else lines.push(chalk.cyan(summary));
  lines.push('');

  for (const r of results) {
    let prefix: string;
    if (r.severity === 'error') prefix = chalk.red(`ERROR [${r.code}]`);
    else if (r.severity === 'warning') prefix = chalk.yellow(`WARN  [${r.code}]`);
    else prefix = chalk.cyan(`INFO  [${r.code}]`);
    const location = r.level ? ` ${r.level}${r.target ? ':' + r.target : ''}` : '';
    lines.push(`${prefix}${location}`);
    lines.push(`  ${r.message}`);
    if (r.file) lines.push(chalk.dim(`  in ${r.file}`));
    if (r.line) lines.push(chalk.dim(`  line ${r.line}`));
    lines.push('');
  }

  return lines.join('\n');
}

export interface StatusInfo {
  name: string;
  header: { present: boolean; summary: string | null; fields: string[] };
  future: { complete: boolean; guarantees: number; behaviors: number };
  shape: { complete: boolean; modules: number; versions: number };
  flow: { complete: boolean; transitions: number };
  impls: { target: string; hasCode: boolean; fileCount: number }[];
  extensions: { name: string; version: string }[];
  imports: { alias: string; path: string }[];
  unknownBlocks: string[];
  structural: { errors: number; warnings: number };
}

export function formatStatus(status: StatusInfo): string {
  const lines: string[] = [];
  lines.push(chalk.bold(`system ${status.name}`));
  lines.push('');

  const check = (complete: boolean) => complete ? chalk.green('\u2713') : chalk.dim('\u2717');

  if (status.header.present) {
    const summary = status.header.summary ?? chalk.dim('(no summary)');
    lines.push(`  ${check(true)} @header  ${chalk.dim(`(${status.header.fields.length} field${status.header.fields.length !== 1 ? 's' : ''})`)}`);
    lines.push(`     ${chalk.dim('summary:')} ${summary}`);
  } else {
    lines.push(`  ${check(false)} @header  ${chalk.dim('none (optional)')}`);
  }
  lines.push(`  ${check(status.future.complete)} @future  ${status.future.complete ? `(${status.future.guarantees} guarantee${status.future.guarantees !== 1 ? 's' : ''}, ${status.future.behaviors} behavior${status.future.behaviors !== 1 ? 's' : ''})` : 'empty'}`);
  lines.push(`  ${check(status.shape.complete)} @shape   ${status.shape.complete ? `(${status.shape.modules} module${status.shape.modules !== 1 ? 's' : ''}, ${status.shape.versions} version choice${status.shape.versions !== 1 ? 's' : ''})` : 'empty'}`);
  lines.push(`  ${check(status.flow.complete)} @flow    ${status.flow.complete ? `(${status.flow.transitions} transition${status.flow.transitions !== 1 ? 's' : ''})` : 'empty'}`);

  if (status.impls.length === 0) {
    lines.push(`  ${check(false)} @impl    empty`);
  } else {
    for (const impl of status.impls) {
      const implLabel = impl.fileCount > 0
        ? `${impl.fileCount} file${impl.fileCount !== 1 ? 's' : ''}`
        : impl.hasCode ? 'has code' : 'empty';
      lines.push(`  ${check(impl.hasCode)} @impl(${impl.target})  ${implLabel}`);
    }
  }

  if (status.imports.length > 0) {
    lines.push('');
    lines.push(chalk.bold('  imports'));
    for (const imp of status.imports) {
      lines.push(`     ${chalk.cyan('\u2192')} ${imp.alias} ${chalk.dim('= ' + imp.path)}`);
    }
  }

  if (status.extensions.length > 0 || status.unknownBlocks.length > 0) {
    lines.push('');
    lines.push(chalk.bold('  extensions'));
    for (const ext of status.extensions) {
      lines.push(`     ${chalk.cyan('\u25C6')} ${ext.name} ${chalk.dim('v' + ext.version)}`);
    }
    if (status.unknownBlocks.length > 0) {
      const uniq = [...new Set(status.unknownBlocks)];
      lines.push(`     ${chalk.dim('blocks:')} ${uniq.map(n => '@' + n).join(', ')}`);
    }
  }

  lines.push('');
  const structOk = status.structural.errors === 0;
  lines.push(`  validity: structural ${structOk ? chalk.green('PASS') : chalk.red(`FAIL (${status.structural.errors} errors)`)}`);

  return lines.join('\n');
}

export function formatSemanticPrompt(pair: SemanticCheckPair): string {
  const lines: string[] = [];
  lines.push(chalk.cyan(`\n--- Semantic Check: ${pair.upperLevel} -> ${pair.lowerLevel} ---\n`));
  lines.push(pair.prompt);
  lines.push(chalk.cyan('\n--- End Check ---\n'));
  return lines.join('\n');
}

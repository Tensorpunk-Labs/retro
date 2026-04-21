import { Command } from 'commander';
import { readFileSync } from 'node:fs';
import chalk from 'chalk';
import { parse } from '@retro/parser';
import { startVizServer } from '../viz/server.js';

export function vizCommand(): Command {
  return new Command('viz')
    .description('Launch visual companion dashboard for a .retro file')
    .argument('<file>', 'Path to .retro file')
    .option('--port <port>', 'Port number', parseInt)
    .action(async (file: string, opts: { port?: number }) => {
      // Verify file is readable and parseable
      let source: string;
      try {
        source = readFileSync(file, 'utf-8');
      } catch {
        console.error(chalk.red(`Cannot read file: ${file}`));
        process.exit(1);
      }

      const result = parse(source);
      if (!result.ok) {
        console.error(chalk.yellow('PARSE WARNING — dashboard will show errors'));
        for (const err of result.errors) {
          console.error(chalk.yellow(`  line ${err.line}:${err.column} — ${err.message}`));
        }
      }

      // Start the viz server
      const server = await startVizServer(file, opts.port);

      console.log(chalk.bold('\nRetro Visual Companion'));
      console.log(chalk.green(`  Watching: ${file}`));
      console.log(chalk.green(`  Dashboard: ${chalk.underline(server.url)}`));
      console.log(chalk.dim('  Press Ctrl+C to stop\n'));

      // Keep running until SIGINT
      process.on('SIGINT', () => {
        console.log(chalk.dim('\nStopping visual companion...'));
        server.close();
        process.exit(0);
      });

      // Prevent Node from exiting
      setInterval(() => {}, 1 << 30);
    });
}

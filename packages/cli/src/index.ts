#!/usr/bin/env node

import { Command } from 'commander';
import { initCommand } from './commands/init.js';
import { validateCommand } from './commands/validate.js';
import { statusCommand } from './commands/status.js';
import { emitCommand } from './commands/emit.js';
import { deltaCommand } from './commands/delta.js';
import { versionsCommand } from './commands/versions.js';
import { vizCommand } from './commands/viz.js';
import { astCommand } from './commands/ast.js';

const program = new Command();

program
  .name('retro')
  .description('Retro \u2014 retrograde programming language CLI')
  .version('0.1.0');

program.addCommand(initCommand());
program.addCommand(validateCommand());
program.addCommand(statusCommand());
program.addCommand(emitCommand());
program.addCommand(deltaCommand());
program.addCommand(versionsCommand());
program.addCommand(vizCommand());
program.addCommand(astCommand());

program.parse();

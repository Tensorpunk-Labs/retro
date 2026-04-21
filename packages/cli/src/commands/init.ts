import { Command } from 'commander';
import { writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';

export function initCommand(): Command {
  return new Command('init')
    .description('Scaffold a new .retro file from a natural language prompt')
    .argument('<prompt>', 'Natural language description of the system')
    .option('-o, --output <file>', 'Output file path')
    .action((prompt: string, opts: { output?: string }) => {
      // Derive filename from prompt
      const slug = prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const filename = opts.output ?? `${slug}.retro`;
      const filepath = path.resolve(filename);

      if (existsSync(filepath)) {
        console.error(chalk.red(`File already exists: ${filepath}`));
        process.exit(1);
      }

      const content = `// Prompt: ${prompt}
//
// Fill @future with guarantees, then @shape with ingredients, then run:
//   retro validate ${filename}

system ${toPascalCase(slug)} {

  @future {
    // What must be true? Declare guarantees and behaviors.
    //   guarantee example_name {
    //     description: "what must be true"
    //     constraint: metric < threshold
    //   }
  }

  // @shape — Your ingredients. What building blocks exist?
  // What specific technologies are you using for each?
  //   module ExampleModule {
  //     serves: [guarantee_name]
  //     accepts: [InputType]
  //     emits: [OutputType]
  //     @version("tech-choice-a", active) { backend: redis }
  //     @version("tech-choice-b", dormant, reason: "...") { backend: postgres }
  //   }
}
`;

      writeFileSync(filepath, content, 'utf-8');
      console.log(chalk.green(`Created ${filename}`));
      console.log(chalk.dim(`Prompt stored as comment. Fill @future, then run: retro validate ${filename}`));
    });
}

function toPascalCase(slug: string): string {
  return slug
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

# Contributing to Retro

Thanks for considering a contribution. Retro is open source under Apache 2.0; the public repo at [github.com/Tensorpunk-Labs/retro](https://github.com/Tensorpunk-Labs/retro) is a curated mirror of the development repo at Tensorpunk Labs.

## Issues and discussion

- **Bugs** — open an issue with a minimal reproducing `.retro` file (or the smallest input that triggers the parser/validator behavior). Include the output of `retro validate --structural-only <file>` and the version (`retro --version` if available, otherwise the commit SHA).
- **Feature ideas** — open an issue first to discuss scope. Retro core stays small; many ideas are better expressed as extensions (`docs/extensions.md`).
- **Questions** — issues are fine for now; a discussions board may follow.

## Pull requests

1. Fork and branch from `main`.
2. Make your change. Keep PRs focused — one bug fix or one feature per PR.
3. **Run the test suite**: `pnpm install && pnpm build && pnpm test`. All 76+ tests must pass.
4. Add a test for any new parser/validator behavior. Tests live in `packages/parser/tests/`, `packages/validator/tests/`, `packages/cli/tests/`.
5. If your change touches the language grammar (parser or AST), update `docs/grammar-quick-ref.md`.
6. Open the PR with a clear description of what changed and why. Reference any related issue.

PRs to the public mirror are reviewed and, when accepted, replayed onto the upstream development repo. The public repo is regenerated from upstream periodically; small drift between merge timing and the next regeneration is normal.

## Areas where contributions are especially welcome

- **New examples** for `examples/` — particularly cross-language `@impl` demonstrations or interesting `@version` use cases.
- **Tier-2 schema enforcement** — `S016`/`S017` rules that turn the `@extension.schema` declaration from documentation into a validator check.
- **Editor integrations** — VS Code syntax highlighting, JetBrains plugin, tree-sitter grammar.
- **Output formats** for `retro emit` — currently writes raw `@impl` blocks; could grow to scaffold tsconfig.json, package.json, etc.
- **`retro viz` upgrades** — the crystal/graph dashboard is intentionally minimal; richer visualizations welcome.

## Areas to NOT contribute (yet)

- **New core blocks.** The five-block core (`@header`, `@future`, `@shape`, `@flow`, `@impl`) is intentionally bounded. Domain-specific vocabularies belong in extensions, not core.
- **Major language redesigns.** Open an issue first; the `.retro` grammar is now load-bearing for downstream consumers.
- **Bundled commercial dependencies.** Anything that requires a paid SaaS to build/test belongs in a separate optional package, not the core.

## Code style

- TypeScript, strict mode. The validator/parser don't reach for clever runtime tricks; structural rules and AST traversals stay readable.
- Comments are sparse — the WHY of a non-obvious choice belongs in a comment, the WHAT belongs in well-named identifiers.
- Tests use Vitest. Snapshot tests are fine for AST shapes; prefer assertion-style for behavior.
- Don't add files that aren't required by the change.

## License

By submitting a contribution you agree to license your work under Apache 2.0, the same license that governs the rest of Retro core. See [LICENSE](LICENSE).

## Thank you

Retro's value is the constraint propagation between levels — between intent and code. Every contribution that strengthens that loop helps the whole project.

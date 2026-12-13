# Contributing to `mcp-bridge-parser`

Thank you for helping improve `mcp-bridge-parser`! Contributions of bug fixes, OpenAPI 3.0/3.1 edge-case tests, and documentation improvements are always welcome.

## Development Setup

Requirements: **Node.js >= 18** and **npm**.

```bash
git clone https://github.com/stormlive-ai/mcp-bridge-parser.git
cd mcp-bridge-parser
npm install
```

### Useful Commands

| Command | Description |
| :--- | :--- |
| `npm run typecheck` | Run strict TypeScript type-checking (`tsc --noEmit`) |
| `npm run build` | Bundle ESM (`dist/index.mjs`), CJS (`dist/index.js`), and types (`dist/index.d.ts`) |
| `npm test` | Run the native Node.js test suite (`node --test`) |
| `npm run dev` | Watch mode rebuilds during local development |

## Design Principles

Please keep these core constraints in mind when submitting pull requests:

1. **Zero network or disk I/O:** The parser must remain pure and runtime-agnostic (Node.js, browsers, Deno, Bun, Workers). Do not import Node built-ins (`fs`, `http`, `path`) in `src/`.
2. **Minimal dependencies:** `js-yaml` is the sole runtime dependency. Avoid adding extra runtime packages.
3. **Test edge cases:** Every bug fix or OpenAPI parsing enhancement should include a regression test in `test/parser.test.mjs`.
4. **Type safety:** Run `npm run typecheck`, `npm run build`, and `npm test` before opening a pull request.

## Reporting Issues

When filing a bug report, please include a minimal OpenAPI JSON or YAML snippet that reproduces the issue along with the expected vs. actual output.

Looking to submit an MCP server or API to the [mcpbridge.org](https://mcpbridge.org/) directory instead? Open an issue in **[stormlive-ai/mcp-bridge-docs](https://github.com/stormlive-ai/mcp-bridge-docs/issues/new/choose)**.

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/logo.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/logo-light.svg" />
  <img src="./assets/logo.svg" alt="MCP-Bridge Logo" width="76" height="76" />
</picture>

# mcp-bridge-parser

**Convert any OpenAPI 3.x specification into a ready-to-use Model Context Protocol (MCP) server configuration.**

Works in Node.js, browsers, Deno, Bun, and edge runtimes — zero network I/O, strict TypeScript types, and a ~4.5 KB gzipped footprint.

[![CI](https://github.com/stormlive-ai/mcp-bridge-parser/actions/workflows/ci.yml/badge.svg)](https://github.com/stormlive-ai/mcp-bridge-parser/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/mcp-bridge-parser?color=3b82f6)](https://www.npmjs.com/package/mcp-bridge-parser)
[![npm downloads](https://img.shields.io/npm/dm/mcp-bridge-parser?color=38bdf8)](https://www.npmjs.com/package/mcp-bridge-parser)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e.svg)](./LICENSE)

[Try Live Converter](https://mcpbridge.org/convert/) · [API Directory](https://mcpbridge.org/directory/) · [MCP Server Index](https://mcpbridge.org/mcp-server/) · [Documentation](https://github.com/stormlive-ai/mcp-bridge-docs)

</div>

---

## Why `mcp-bridge-parser`?

| Capability | Details |
| :--- | :--- |
| **Universal Runtime** | Pure JavaScript/TypeScript with zero `fs` or `http` dependencies — runs in Node.js (`>= 18`), browsers, Deno, Bun, and Cloudflare Workers. |
| **JSON & YAML Native** | Accepts JSON strings, indented YAML strings (auto-dedented), or pre-parsed JavaScript objects. |
| **Deep `$ref` Resolution** | Recursively resolves internal JSON Pointer references (`#/components/...`), protects against circular references, and merges OpenAPI 3.1 sibling overrides. |
| **Nullable Standardization** | Converts OpenAPI 3.0 `nullable: true` fields into JSON Schema 2020-12 `type: ["<type>", "null"]` notation. |
| **Pre-flight Spec Validation** | Flags missing descriptions, missing or duplicate `operationId`s, and undeclared path parameters before deployment. |
| **Tiny & Tree-shakeable** | Ships ESM, CJS, and `.d.ts` declarations (`sideEffects: false`) with `js-yaml` as the sole runtime dependency. |

---

## How It Works

```mermaid
flowchart LR
    A["OpenAPI 3.0 / 3.1<br/>(JSON · YAML · Object)"] --> B["Parse & Dedent"]
    B --> C["Deep $ref Resolver<br/>+ 3.1 Sibling Merge"]
    C --> D["Nullable Normalizer<br/>(JSON Schema)"]
    C --> E["Pre-flight Validator<br/>(5 Rules)"]
    D --> F["McpConfig Output<br/>(tools + inputSchema)"]
    E --> F
```

---

## Installation

```bash
# npm
npm install mcp-bridge-parser

# pnpm
pnpm add mcp-bridge-parser

# yarn
yarn add mcp-bridge-parser

# bun
bun add mcp-bridge-parser
```

---

## Quick Start

### Parse YAML or JSON

```ts
import { parseOpenApiSpec } from "mcp-bridge-parser"

const config = parseOpenApiSpec(`
  openapi: "3.0.0"
  info:
    title: Weather API
    version: "1.0.0"
    description: Forecast and current weather data
  paths:
    /weather/{city}:
      get:
        summary: Get current weather
        description: Fetch real-time weather conditions for a city
        operationId: getCurrentWeather
        parameters:
          - name: city
            in: path
            required: true
            schema:
              type: string
        responses:
          "200":
            description: Weather response
`)

console.log(JSON.stringify(config, null, 2))
```

<details>
<summary><strong>View generated <code>McpConfig</code> output</strong></summary>

```json
{
  "mcpServers": {
    "weather_api": {
      "command": "npx",
      "args": ["-y", "@mcp/weather_api"],
      "env": {},
      "tools": [
        {
          "name": "get_current_weather",
          "description": "Get current weather. Fetch real-time weather conditions for a city URL: GET /weather/{city}",
          "inputSchema": {
            "type": "object",
            "properties": {
              "city": {
                "type": "string"
              }
            },
            "required": ["city"]
          }
        }
      ]
    }
  },
  "validationIssues": []
}
```

</details>

### Parse a Pre-parsed Object

```ts
import { parseSpecObject } from "mcp-bridge-parser"

const spec = {
  openapi: "3.1.0",
  info: {
    title: "Stripe API",
    version: "2024-01-01",
    description: "Payment and billing operations",
  },
  paths: {
    "/v1/customers": {
      get: {
        summary: "List customers",
        description: "Returns a paginated list of customers",
        operationId: "listCustomers",
      },
    },
  },
}

const config = parseSpecObject(spec)
console.log(config.mcpServers.stripe_api.tools[0].name)
// => "list_customers"
```

### Inspect Pre-flight Validation Issues

```ts
import { parseOpenApiSpec, type ValidationIssue } from "mcp-bridge-parser"

const { mcpServers, validationIssues = [] } = parseOpenApiSpec(rawSpec)

for (const issue of validationIssues as ValidationIssue[]) {
  console.log(`[${issue.severity.toUpperCase()}] ${issue.rule}: ${issue.message} (${issue.path})`)
}
```

> [!TIP]
> Want to test a spec visually without installing anything? Paste any OpenAPI JSON or YAML spec at **[mcpbridge.org/convert/](https://mcpbridge.org/convert/)** — conversion runs 100% client-side in your browser using this library.

---

## API Reference

### `parseOpenApiSpec(input)`

Parses an OpenAPI 3.x (or Swagger 2.0) specification from a JSON string, YAML string, or plain JavaScript object. Throws an `Error` if the input cannot be parsed or lacks a version field (`openapi`/`swagger`) or non-empty `paths`.

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `input` | `string \| Record<string, unknown>` | Raw JSON/YAML string or pre-parsed OpenAPI object |
| **Returns** | `McpConfig` | Generated `mcpServers` map and `validationIssues` array |

### `parseSpecObject(spec)`

Parses an already-deserialized OpenAPI object directly without running JSON/YAML parsing.

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `spec` | `Record<string, unknown>` | Pre-parsed OpenAPI specification object |
| **Returns** | `McpConfig` | Generated `mcpServers` map and `validationIssues` array |

### Exported TypeScript Types

```ts
export interface McpConfig {
  mcpServers: Record<string, McpServerConfig>
  validationIssues?: ValidationIssue[]
}

export interface McpServerConfig {
  command: string
  args: string[]
  env: Record<string, string>
  tools: McpTool[]
}

export interface McpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface ValidationIssue {
  rule: string
  severity: "error" | "warn"
  message: string
  path?: string
}

export interface OpenApiSpec {
  openapi?: string
  swagger?: string
  info?: { title?: string; version?: string; description?: string }
  paths?: Record<string, Record<string, unknown>>
}
```

### Pre-flight Validation Rules

| Rule | Severity | What It Checks |
| :--- | :---: | :--- |
| `info-description` | `warn` | `info.description` is present to give AI clients top-level API context |
| `operation-operationId` | `error` | Every HTTP operation defines a non-empty `operationId` |
| `operationId-unique` | `error` | No two operations share the same `operationId` |
| `operation-description` | `warn` | Every operation includes a `description` explaining what the tool does |
| `path-params-match` | `error` | Every `{param}` path template variable has a matching `in: "path"` declaration |

---

## Compatibility

| Environment / Client | Status | Notes |
| :--- | :---: | :--- |
| **Node.js** (`18`, `20`, `22`, `24`) | Supported | Tested on every push in GitHub Actions (ESM + CJS) |
| **Browsers / Edge Workers** | Supported | Zero Node built-ins; runs cleanly in Cloudflare Workers & browsers |
| **Deno & Bun** | Supported | Standard ESM package exports |
| **Claude Desktop / Cursor / VS Code / Windsurf** | Compatible | Generates standard `mcpServers` JSON structure and JSON Schema tool definitions |

---

## Part of MCP-Bridge

`mcp-bridge-parser` is the open-source parsing engine powering **[mcpbridge.org](https://mcpbridge.org/)**:

- **[OpenAPI → MCP Converter](https://mcpbridge.org/convert/)** — Free, private, 100% browser-based spec conversion
- **[API Integration Directory](https://mcpbridge.org/directory/)** — 1,019 public API integration guides with verified launch configs
- **[Native MCP Server Index](https://mcpbridge.org/mcp-server/)** — 99 hand-verified MCP servers with live health checks and setup caveats
- **[Framework Rules](https://mcpbridge.org/rules/)** — 28 `.cursorrules` templates for popular stacks
- **[Community Docs & Submissions](https://github.com/stormlive-ai/mcp-bridge-docs)** — Guides, issue templates, and open-source directory submissions

---

## Development

```bash
git clone https://github.com/stormlive-ai/mcp-bridge-parser.git
cd mcp-bridge-parser
npm install

npm run typecheck   # Strict TypeScript check
npm run build       # Build ESM, CJS, and .d.ts bundles with tsup
npm test            # Run the Node.js test suite
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines on reporting edge cases or opening pull requests.

---

## License

MIT © [stormlive-ai](https://github.com/stormlive-ai) — see [LICENSE](./LICENSE).

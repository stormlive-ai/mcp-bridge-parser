# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| Latest (`main` / latest npm release) | Yes |
| Older releases | No |

## Reporting a Vulnerability

If you discover a security vulnerability in `mcp-bridge-parser` (for example, prototype pollution, ReDoS, or unsafe YAML/JSON parsing), please report it privately rather than opening a public issue.

- **Email:** [security@mcpbridge.org](mailto:security@mcpbridge.org)
- **RFC 9116:** [https://mcpbridge.org/.well-known/security.txt](https://mcpbridge.org/.well-known/security.txt)

Please include:
1. The version of `mcp-bridge-parser` and Node.js/runtime used.
2. A minimal OpenAPI input or script reproducing the issue.
3. Potential impact (if known).

## Response Expectations

`mcp-bridge-parser` is maintained independently by Storm (`@stormlive-ai`). Reports are acknowledged within 3 business days, and confirmed issues are patched with a regression test and released to npm.

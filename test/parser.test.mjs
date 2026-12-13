import { describe, it } from "node:test"
import { strict as assert } from "node:assert"
import { createRequire } from "node:module"
import { parseOpenApiSpec, parseSpecObject } from "../dist/index.mjs"

const require = createRequire(import.meta.url)

describe("mcp-bridge-parser - New Features", () => {
  it("resolves internal schema references recursively", () => {
    const spec = {
      openapi: "3.0.0",
      info: { title: "Ref Test API", version: "1.0.0", description: "Test description" },
      paths: {
        "/users": {
          post: {
            summary: "Create User",
            operationId: "createUser",
            description: "Creates a user",
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    $ref: "#/components/schemas/UserRequest"
                  }
                }
              }
            }
          }
        }
      },
      components: {
        schemas: {
          UserRequest: {
            type: "object",
            properties: {
              profile: { $ref: "#/components/schemas/Profile" }
            },
            required: ["profile"]
          },
          Profile: {
            type: "object",
            properties: {
              name: { type: "string" }
            }
          }
        }
      }
    }

    const result = parseSpecObject(spec)
    const tool = result.mcpServers.ref_test_api.tools[0]
    
    // Checks that properties are resolved directly at the root and recursively inside profile
    assert.ok(tool.inputSchema.properties["profile"])
    assert.ok(tool.inputSchema.properties["body.profile"])
    assert.equal(tool.inputSchema.properties["profile"].type, "object")
    assert.ok(tool.inputSchema.properties["profile"].properties.name)
    assert.equal(tool.inputSchema.properties["profile"].properties.name.type, "string")
  })

  it("handles OpenAPI 3.1 reference sibling overrides", () => {
    const spec = {
      openapi: "3.1.0",
      info: { title: "Sibling API", version: "1.0.0", description: "Test description" },
      paths: {
        "/users": {
          get: {
            summary: "Get User",
            operationId: "getUser",
            description: "Gets a user",
            parameters: [
              {
                $ref: "#/components/parameters/UserId",
                description: "Overridden description for this operation"
              }
            ]
          }
        }
      },
      components: {
        parameters: {
          UserId: {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
            description: "Original description"
          }
        }
      }
    }

    const result = parseSpecObject(spec)
    const tool = result.mcpServers.sibling_api.tools[0]
    assert.ok(tool.inputSchema.properties.id)
    assert.equal(tool.inputSchema.properties.id.description, "Overridden description for this operation")
  })

  it("converts nullable: true into array type notation", () => {
    const spec = {
      openapi: "3.0.0",
      info: { title: "Nullable API", version: "1.0.0", description: "Test description" },
      paths: {
        "/items": {
          get: {
            summary: "Get Item",
            operationId: "getItem",
            description: "Gets an item",
            parameters: [
              {
                name: "tag",
                in: "query",
                schema: {
                  type: "string",
                  nullable: true
                }
              }
            ]
          }
        }
      }
    }

    const result = parseSpecObject(spec)
    const tool = result.mcpServers.nullable_api.tools[0]
    const tagSchema = tool.inputSchema.properties.tag
    assert.deepEqual(tagSchema.type, ["string", "null"])
    assert.strictEqual(tagSchema.nullable, undefined)
  })

  it("reports Spectral-compliant validations", () => {
    const spec = {
      openapi: "3.0.0",
      info: { title: "Invalid API", version: "1.0.0" }, // missing info.description (warn)
      paths: {
        "/items/{itemId}": {
          get: {
            summary: "Get Item",
            // missing operationId (error)
            // missing description (warn)
            parameters: [] // missing itemId declaration (error)
          },
          post: {
            summary: "Create Item",
            operationId: "dupId",
            description: "Creates an item"
          }
        },
        "/other": {
          post: {
            summary: "Duplicate ID",
            operationId: "dupId", // duplicate operationId (error)
            description: "Other duplicate"
          }
        }
      }
    }

    const result = parseSpecObject(spec)
    assert.ok(result.validationIssues)
    
    const rules = result.validationIssues.map(issue => issue.rule)
    assert.ok(rules.includes("info-description"))
    assert.ok(rules.includes("operation-operationId"))
    assert.ok(rules.includes("operationId-unique"))
    assert.ok(rules.includes("operation-description"))
    assert.ok(rules.includes("path-params-match"))

    const infoDescIssue = result.validationIssues.find(i => i.rule === "info-description")
    assert.equal(infoDescIssue.severity, "warn")

    const opIdIssue = result.validationIssues.find(i => i.rule === "operation-operationId")
    assert.equal(opIdIssue.severity, "error")

    const uniqIssue = result.validationIssues.find(i => i.rule === "operationId-unique")
    assert.equal(uniqIssue.severity, "error")

    const matchIssue = result.validationIssues.find(i => i.rule === "path-params-match")
    assert.equal(matchIssue.severity, "error")
  })

  it("handles circular schema references without infinite recursion", () => {
    const spec = {
      openapi: "3.0.0",
      info: { title: "Circular API", version: "1.0.0", description: "Circular ref test" },
      paths: {
        "/nodes": {
          post: {
            summary: "Create node",
            operationId: "createNode",
            description: "Creates a recursive tree node",
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/TreeNode" }
                }
              }
            }
          }
        }
      },
      components: {
        schemas: {
          TreeNode: {
            type: "object",
            properties: {
              label: { type: "string" },
              parent: { $ref: "#/components/schemas/TreeNode" }
            }
          }
        }
      }
    }

    const result = parseSpecObject(spec)
    const props = result.mcpServers.circular_api.tools[0].inputSchema.properties
    assert.equal(props.label.type, "string")
    assert.equal(props.parent.type, "object")
    assert.match(props.parent.description, /Circular reference/)
  })

  it("supports CommonJS require() imports", () => {
    const cjs = require("../dist/index.js")
    assert.equal(typeof cjs.parseOpenApiSpec, "function")
    assert.equal(typeof cjs.parseSpecObject, "function")

    const result = cjs.parseSpecObject({
      openapi: "3.0.0",
      info: { title: "CJS API", version: "1.0.0", description: "CJS smoke test" },
      paths: {
        "/health": {
          get: {
            summary: "Health check",
            operationId: "healthCheck",
            description: "Returns service health",
          },
        },
      },
    })
    assert.equal(result.mcpServers.cjs_api.tools[0].name, "health_check")
  })
})

import yaml from "js-yaml"
import type { McpConfig, McpTool, OpenApiSpec, ValidationIssue } from "./types"

function lookupRef(ref: string, root: any): any {
  if (!ref.startsWith("#/")) return null
  const parts = ref.slice(2).split("/")
  let current = root
  for (const part of parts) {
    const decodedPart = part.replace(/~1/g, "/").replace(/~0/g, "~")
    if (current && typeof current === "object" && decodedPart in current) {
      current = current[decodedPart]
    } else {
      return null
    }
  }
  return current
}

function resolveRefs(schema: any, root: any, seen: Set<string> = new Set()): any {
  if (!schema || typeof schema !== "object") return schema

  if (schema.$ref && typeof schema.$ref === "string") {
    const ref = schema.$ref
    if (seen.has(ref)) {
      return { type: "object", description: `Circular reference to ${ref}` }
    }
    const resolved = lookupRef(ref, root)
    if (resolved) {
      seen.add(ref)
      const siblingFields = { ...schema }
      delete siblingFields.$ref
      const resolvedTarget = resolveRefs(resolved, root, new Set(seen))
      const resolvedMerged =
        Object.keys(siblingFields).length > 0
          ? mergeDeep(resolvedTarget, siblingFields, root, new Set(seen))
          : resolvedTarget
      seen.delete(ref)
      return resolvedMerged
    }
    return schema
  }

  if (Array.isArray(schema)) {
    return schema.map(item => resolveRefs(item, root, seen))
  }

  const result: any = {}
  for (const [key, val] of Object.entries(schema)) {
    result[key] = resolveRefs(val, root, seen)
  }
  return result
}

function mergeDeep(target: any, source: any, root: any, seen: Set<string>): any {
  if (!target || typeof target !== "object" || !source || typeof source !== "object") {
    return resolveRefs(source !== undefined ? source : target, root, seen)
  }

  if (Array.isArray(target) || Array.isArray(source)) {
    return resolveRefs(source !== undefined ? source : target, root, seen)
  }

  const result = { ...target }
  for (const [key, val] of Object.entries(source)) {
    if (key in result) {
      result[key] = mergeDeep(result[key], val, root, seen)
    } else {
      result[key] = resolveRefs(val, root, seen)
    }
  }
  return result
}

function normalizeNullable(schema: any): any {
  if (!schema || typeof schema !== "object") return schema

  if (Array.isArray(schema)) {
    return schema.map(normalizeNullable)
  }

  const result = { ...schema }
  if (result.nullable === true) {
    if (typeof result.type === "string") {
      result.type = [result.type, "null"]
    } else if (Array.isArray(result.type)) {
      if (!result.type.includes("null")) {
        result.type = [...result.type, "null"]
      }
    }
    delete result.nullable
  }

  for (const [key, val] of Object.entries(result)) {
    if (val && typeof val === "object") {
      result[key] = normalizeNullable(val)
    }
  }

  return result
}

export function normalizeToolName(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
}

function runValidation(spec: Record<string, any>): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  const info = spec.info
  if (!info || typeof info !== "object" || !info.description) {
    issues.push({
      rule: "info-description",
      severity: "warn",
      message: "API metadata must contain a detailed description of the server scope.",
      path: "$.info.description",
    })
  }

  const paths = spec.paths
  if (paths && typeof paths === "object") {
    const seenOperationIds = new Map<string, string[]>()

    for (const [path, methods] of Object.entries(paths)) {
      if (!methods || typeof methods !== "object" || Array.isArray(methods)) continue

      const pathParams = (path.match(/\{([^}]+)\}/g) || []).map((m) => m.slice(1, -1))

      for (const [method, op] of Object.entries(methods)) {
        if (!["get", "put", "post", "delete", "options", "head", "patch", "trace"].includes(method.toLowerCase())) {
          continue
        }
        if (!op || typeof op !== "object" || Array.isArray(op)) continue

        const opId = (op as any).operationId
        const opPath = `$.paths['${path}'].${method}`

        if (!opId || typeof opId !== "string" || opId.trim() === "") {
          issues.push({
            rule: "operation-operationId",
            severity: "error",
            message: `Every path operation must have an operationId. Missing in ${method.toUpperCase()} ${path}`,
            path: opPath + ".operationId",
          })
        } else {
          const currentLoc = `${method.toUpperCase()} ${path}`
          if (seenOperationIds.has(opId)) {
            const locations = seenOperationIds.get(opId)!
            issues.push({
              rule: "operationId-unique",
              severity: "error",
              message: `OperationId '${opId}' must be unique across all paths. Duplicated in ${currentLoc} and ${locations.join(", ")}`,
              path: opPath + ".operationId",
            })
            locations.push(currentLoc)
          } else {
            seenOperationIds.set(opId, [currentLoc])
          }
        }

        if (!(op as any).description || typeof (op as any).description !== "string" || (op as any).description.trim() === "") {
          issues.push({
            rule: "operation-description",
            severity: "warn",
            message: `Operations must have a description explaining what the tool does. Missing in ${method.toUpperCase()} ${path}`,
            path: opPath + ".description",
          })
        }

        if (pathParams.length > 0) {
          const opParams = Array.isArray((op as any).parameters) ? (op as any).parameters : []
          const pathParamsList = Array.isArray((methods as any).parameters) ? (methods as any).parameters : []
          const allParams = [...opParams, ...pathParamsList]

          for (const paramName of pathParams) {
            const hasDeclaration = allParams.some((p) => {
              const resolved = resolveRefs(p, spec)
              return resolved && resolved.name === paramName && resolved.in === "path"
            })

            if (!hasDeclaration) {
              issues.push({
                rule: "path-params-match",
                severity: "error",
                message: `Path parameter '${paramName}' must be defined in the parameters array. Missing declaration in ${method.toUpperCase()} ${path}`,
                path: opPath,
              })
            }
          }
        }
      }
    }
  }

  return issues
}

export function parseSpecObject(spec: Record<string, unknown>): McpConfig {
  const hasVersion = typeof spec.openapi === "string" || typeof spec.swagger === "string"
  const hasPaths =
    spec.paths !== null &&
    typeof spec.paths === "object" &&
    !Array.isArray(spec.paths) &&
    Object.keys(spec.paths).length > 0

  if (!hasVersion || !hasPaths) {
    throw new Error("Not a valid OpenAPI spec (missing openapi/swagger version or paths)")
  }

  const openApiSpec = spec as OpenApiSpec
  const paths = openApiSpec.paths || {}
  const info = openApiSpec.info || {}
  const apiName = normalizeToolName(info.title || "my-api") || "my_api"

  const tools: McpTool[] = []
  const validationIssues = runValidation(spec)

  for (const [path, methods] of Object.entries(paths)) {
    if (!methods || typeof methods !== "object" || Array.isArray(methods)) continue

    const pathParamsList = Array.isArray((methods as any).parameters) ? (methods as any).parameters : []

    for (const method of ["get", "put", "post", "delete", "options", "head", "patch", "trace"]) {
      const op = methods[method] as Record<string, unknown> | undefined
      if (!op) continue

      const summary = (op.summary as string) || ""
      const description = (op.description as string) || ""

      let toolName = ""
      if (typeof op.operationId === "string" && op.operationId.trim() !== "") {
        toolName = normalizeToolName(op.operationId)
      } else if (typeof op.summary === "string" && op.summary.trim() !== "") {
        toolName = normalizeToolName(op.summary)
      } else {
        toolName = normalizeToolName(`${method}_${path}`)
      }

      if (!toolName) {
        toolName = `endpoint_${tools.length + 1}`
      }

      const summaryText = summary ? `${summary}. ` : ""
      const descriptionText = description ? `${description} ` : ""
      const urlText = `URL: ${method.toUpperCase()} ${path}`
      const toolDescription = `${summaryText}${descriptionText}${urlText}`.trim()

      const opParams = Array.isArray(op.parameters) ? op.parameters : []
      const allParams = [...opParams, ...pathParamsList]

      const properties: Record<string, unknown> = {}
      const required: string[] = []

      for (const param of allParams) {
        const resolvedParam = resolveRefs(param, spec)
        if (!resolvedParam || typeof resolvedParam !== "object" || !resolvedParam.name) continue

        const pName = resolvedParam.name as string
        const resolvedSchema = resolvedParam.schema ? resolveRefs(resolvedParam.schema, spec) : { type: "string" }
        const pSchema = normalizeNullable(resolvedSchema)

        if (resolvedParam.description && typeof pSchema === "object" && pSchema !== null) {
          ;(pSchema as any).description = resolvedParam.description
        }

        properties[pName] = pSchema
        if (resolvedParam.required === true && !required.includes(pName)) {
          required.push(pName)
        }
      }

      const requestBody = op.requestBody ? resolveRefs(op.requestBody, spec) : undefined
      if (requestBody && typeof requestBody === "object") {
        const content = requestBody.content as Record<string, any> | undefined
        if (content && typeof content === "object") {
          const jsonKey = Object.keys(content).find((key) => key.includes("json"))
          const mediaType = jsonKey ? content[jsonKey] : content[Object.keys(content)[0]]
          if (mediaType && typeof mediaType === "object" && mediaType.schema) {
            const resolvedBodySchema = resolveRefs(mediaType.schema, spec)
            const normalizedBodySchema = normalizeNullable(resolvedBodySchema)

            if (normalizedBodySchema && typeof normalizedBodySchema === "object" && !Array.isArray(normalizedBodySchema)) {
              if (normalizedBodySchema.properties && typeof normalizedBodySchema.properties === "object") {
                const bodyProps = normalizedBodySchema.properties as Record<string, any>
                const bodyRequired = Array.isArray(normalizedBodySchema.required) ? normalizedBodySchema.required : []

                for (const [key, val] of Object.entries(bodyProps)) {
                  properties[key] = val
                  properties[`body.${key}`] = val

                  if (bodyRequired.includes(key)) {
                    if (!required.includes(key)) required.push(key)
                    if (!required.includes(`body.${key}`)) required.push(`body.${key}`)
                  }
                }
              } else {
                properties["body"] = normalizedBodySchema
                if (requestBody.required === true && !required.includes("body")) {
                  required.push("body")
                }
              }
            }
          }
        }
      }

      const inputSchema: Record<string, any> = {
        type: "object",
        properties: Object.keys(properties).length > 0
          ? properties
          : { params: { type: "object", description: `Parameters for ${method.toUpperCase()} ${path}` } },
      }

      if (required.length > 0) {
        inputSchema.required = required
      }

      tools.push({
        name: toolName,
        description: toolDescription,
        inputSchema,
      })
    }
  }

  return {
    mcpServers: {
      [apiName]: {
        command: "npx",
        args: ["-y", `@mcp/${apiName}`],
        env: {},
        tools,
      },
    },
    validationIssues,
  }
}

export function parseOpenApiSpec(input: string | Record<string, unknown>): McpConfig {
  if (typeof input === "string") {
    const trimmed = dedent(input)
    let spec: Record<string, unknown>

    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        spec = JSON.parse(trimmed)
      } catch (err) {
        throw new Error(`Invalid JSON spec: ${(err as Error).message}`)
      }
    } else {
      try {
        spec = yaml.load(trimmed) as Record<string, unknown>
      } catch (err) {
        throw new Error(`Invalid YAML spec: ${(err as Error).message}`)
      }
    }

    if (!spec || typeof spec !== "object") {
      throw new Error("Invalid input. Please provide a valid OpenAPI spec.")
    }

    return parseSpecObject(spec)
  }

  return parseSpecObject(input)
}

function dedent(input: string): string {
  const lines = input.trim().split(/\r?\n/)
  const indents = lines
    .slice(1)
    .filter((line) => line.trim().length > 0)
    .map((line) => line.match(/^\s*/)?.[0].length ?? 0)
  const minIndent = indents.length > 0 ? Math.min(...indents) : 0

  if (minIndent === 0) return lines.join("\n")

  return lines
    .map((line, index) => {
      if (index === 0) return line
      const match = line.match(/^\s*/)
      const leadingSpaces = match?.[0].length ?? 0
      const sliceLength = Math.min(minIndent, leadingSpaces)
      return line.slice(sliceLength)
    })
    .join("\n")
}

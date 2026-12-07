import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { API_PATHS } from "../constants.js";
import type { ToolContext } from "../context.js";
import { coerceBoolean, nullableUuid } from "../schemas.js";
import { formatCurrency, formatDuration } from "../formatting.js";
import type { Project } from "../types.js";

const colorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/, "Color must be a lowercase hex color like #4caf50");

export function registerProjectTools(server: McpServer, ctx: ToolContext) {
  const { api, orgId } = ctx;

  server.registerTool(
    "solidtime_list_projects",
    {
      title: "List Projects",
      description:
        "List all projects in the organization (all pages). By default only active (non-archived) projects are returned.",
      inputSchema: {
        archived: z
          .enum(["true", "false", "all"])
          .optional()
          .describe("Archived filter: false (default, active only), true (archived only) or all"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      const query = new URLSearchParams();
      if (params.archived) query.set("archived", params.archived);

      const projects = await api.getAllPages<Project>(API_PATHS.projects(orgId), query);
      if (projects.length === 0) {
        return { content: [{ type: "text", text: "No projects found." }] };
      }

      const lines = projects.map((p) => formatProject(p, ctx.currency));
      lines.unshift(`Found ${projects.length} projects:\n`);
      return { content: [{ type: "text", text: lines.join("\n\n") }] };
    }
  );

  server.registerTool(
    "solidtime_create_project",
    {
      title: "Create Project",
      description:
        "Create a new project. The name must be unique per client within the organization.",
      inputSchema: {
        name: z.string().min(1).max(255).describe("Project name"),
        color: colorSchema.describe("Hex color, lowercase (e.g. #4caf50)"),
        is_billable: coerceBoolean.describe("Whether time tracked to this project is billable"),
        client_id: nullableUuid
          .optional()
          .describe("Client UUID to assign (omit or null for a project without client)"),
        billable_rate: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            "Billable rate in cents per hour, in the organization's currency (e.g. 15000 = 150.00)"
          ),
        estimated_time: z.number().int().min(0).optional().describe("Estimated time in seconds"),
        is_public: coerceBoolean
          .optional()
          .describe("Whether the project is visible to all members, not only project members"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (params) => {
      const body: Record<string, unknown> = {
        name: params.name,
        color: params.color,
        is_billable: params.is_billable,
        // The API requires the key to be present, null means "no client"
        client_id: params.client_id ?? null,
      };
      if (params.billable_rate !== undefined) body.billable_rate = params.billable_rate;
      if (params.estimated_time !== undefined) body.estimated_time = params.estimated_time;
      if (params.is_public !== undefined) body.is_public = params.is_public;

      const result = await api.post<{ data: Project }>(API_PATHS.projects(orgId), body);
      return {
        content: [
          {
            type: "text",
            text: `Project created.\n\n${formatProject(result.data, ctx.currency)}`,
          },
        ],
      };
    }
  );

  server.registerTool(
    "solidtime_update_project",
    {
      title: "Update Project",
      description: "Update an existing project. Only provided fields will be changed.",
      inputSchema: {
        id: z.string().uuid().describe("Project UUID to update"),
        name: z.string().min(1).max(255).optional().describe("New project name"),
        color: colorSchema.optional().describe("New hex color, lowercase (e.g. #4caf50)"),
        is_billable: coerceBoolean.optional().describe("New billable status"),
        is_archived: coerceBoolean.optional().describe("Archive or unarchive"),
        is_public: coerceBoolean.optional().describe("Make the project public or private"),
        client_id: nullableUuid
          .optional()
          .describe("New client UUID, or null to remove the client"),
        billable_rate: z
          .number()
          .int()
          .min(0)
          .nullable()
          .optional()
          .describe("New billable rate in cents per hour, or null to remove it"),
        estimated_time: z
          .number()
          .int()
          .min(0)
          .nullable()
          .optional()
          .describe("New estimated time in seconds, or null to remove it"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      // name, color, is_billable and client_id are required on PUT, so fetch current state first.
      // The remaining fields keep their value when omitted.
      const current = await api.get<{ data: Project }>(API_PATHS.project(orgId, params.id));
      const project = current.data;

      const body: Record<string, unknown> = {
        name: params.name ?? project.name,
        color: params.color ?? project.color,
        is_billable: params.is_billable ?? project.is_billable,
        client_id: params.client_id !== undefined ? params.client_id : project.client_id,
      };
      if (params.is_archived !== undefined) body.is_archived = params.is_archived;
      if (params.is_public !== undefined) body.is_public = params.is_public;
      if (params.billable_rate !== undefined) body.billable_rate = params.billable_rate;
      if (params.estimated_time !== undefined) body.estimated_time = params.estimated_time;

      const result = await api.put<{ data: Project }>(API_PATHS.project(orgId, params.id), body);
      return {
        content: [
          {
            type: "text",
            text: `Project updated.\n\n${formatProject(result.data, ctx.currency)}`,
          },
        ],
      };
    }
  );

  server.registerTool(
    "solidtime_delete_project",
    {
      title: "Delete Project",
      description: "Permanently delete a project. This cannot be undone.",
      inputSchema: {
        id: z.string().uuid().describe("Project UUID to delete"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      await api.delete(API_PATHS.project(orgId, params.id));
      return { content: [{ type: "text", text: `Project ${params.id} deleted.` }] };
    }
  );
}

function formatProject(p: Project, currency: string): string {
  const parts = [
    `ID: ${p.id}`,
    `Name: ${p.name}`,
    `Color: ${p.color}`,
    `Billable: ${p.is_billable ? "Yes" : "No"}`,
    `Archived: ${p.is_archived ? "Yes" : "No"}`,
  ];
  if (p.is_public !== undefined) parts.push(`Public: ${p.is_public ? "Yes" : "No"}`);
  if (p.billable_rate !== null) parts.push(`Rate: ${formatCurrency(p.billable_rate, currency)}/h`);
  if (p.client_id) parts.push(`Client ID: ${p.client_id}`);
  if (p.estimated_time !== null) parts.push(`Estimated: ${formatDuration(p.estimated_time)}`);
  if (p.spent_time > 0) parts.push(`Spent: ${formatDuration(p.spent_time)}`);
  return parts.join("\n");
}

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { API_PATHS } from "../constants.js";
import type { ToolContext } from "../context.js";
import type { Tag } from "../types.js";

export function registerTagTools(server: McpServer, ctx: ToolContext) {
  const { api, orgId } = ctx;

  server.registerTool(
    "solidtime_list_tags",
    {
      title: "List Tags",
      description: "List all tags in the organization (all pages).",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async () => {
      const tags = await api.getAllPages<Tag>(API_PATHS.tags(orgId));
      if (tags.length === 0) {
        return { content: [{ type: "text", text: "No tags found." }] };
      }

      const lines = tags.map((t) => `ID: ${t.id}\nName: ${t.name}`);
      lines.unshift(`Found ${tags.length} tags:\n`);
      return { content: [{ type: "text", text: lines.join("\n\n") }] };
    }
  );

  server.registerTool(
    "solidtime_create_tag",
    {
      title: "Create Tag",
      description: "Create a new tag. The name must be unique within the organization.",
      inputSchema: {
        name: z.string().min(1).max(255).describe("Tag name"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (params) => {
      const result = await api.post<{ data: Tag }>(API_PATHS.tags(orgId), { name: params.name });
      return {
        content: [
          {
            type: "text",
            text: `Tag created.\n\nID: ${result.data.id}\nName: ${result.data.name}`,
          },
        ],
      };
    }
  );

  server.registerTool(
    "solidtime_update_tag",
    {
      title: "Update Tag",
      description: "Rename a tag.",
      inputSchema: {
        id: z.string().uuid().describe("Tag UUID to update"),
        name: z.string().min(1).max(255).describe("New tag name"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      const result = await api.put<{ data: Tag }>(API_PATHS.tag(orgId, params.id), {
        name: params.name,
      });
      return {
        content: [
          {
            type: "text",
            text: `Tag updated.\n\nID: ${result.data.id}\nName: ${result.data.name}`,
          },
        ],
      };
    }
  );

  server.registerTool(
    "solidtime_delete_tag",
    {
      title: "Delete Tag",
      description:
        "Permanently delete a tag. Fails if any time entry still uses it; remove it from those entries first. This cannot be undone.",
      inputSchema: {
        id: z.string().uuid().describe("Tag UUID to delete"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      await api.delete(API_PATHS.tag(orgId, params.id));
      return { content: [{ type: "text", text: `Tag ${params.id} deleted.` }] };
    }
  );
}

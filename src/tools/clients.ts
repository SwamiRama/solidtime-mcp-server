import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { API_PATHS } from "../constants.js";
import type { ToolContext } from "../context.js";
import { coerceBoolean } from "../schemas.js";
import type { Client } from "../types.js";

export function registerClientTools(server: McpServer, ctx: ToolContext) {
  const { api, orgId } = ctx;

  async function findClient(id: string): Promise<Client | undefined> {
    const query = new URLSearchParams({ archived: "all" });
    const clients = await api.getAllPages<Client>(API_PATHS.clients(orgId), query);
    return clients.find((c) => c.id === id);
  }

  server.registerTool(
    "solidtime_list_clients",
    {
      title: "List Clients",
      description:
        "List all clients in the organization (all pages). By default only active (non-archived) clients are returned.",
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

      const clients = await api.getAllPages<Client>(API_PATHS.clients(orgId), query);
      if (clients.length === 0) {
        return { content: [{ type: "text", text: "No clients found." }] };
      }

      const lines = clients.map((c) => formatClient(c));
      lines.unshift(`Found ${clients.length} clients:\n`);
      return { content: [{ type: "text", text: lines.join("\n\n") }] };
    }
  );

  server.registerTool(
    "solidtime_create_client",
    {
      title: "Create Client",
      description: "Create a new client. The name must be unique within the organization.",
      inputSchema: {
        name: z.string().min(1).max(255).describe("Client name"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (params) => {
      const result = await api.post<{ data: Client }>(API_PATHS.clients(orgId), {
        name: params.name,
      });
      return {
        content: [{ type: "text", text: `Client created.\n\n${formatClient(result.data)}` }],
      };
    }
  );

  server.registerTool(
    "solidtime_update_client",
    {
      title: "Update Client",
      description: "Rename a client and/or archive or unarchive it.",
      inputSchema: {
        id: z.string().uuid().describe("Client UUID to update"),
        name: z.string().min(1).max(255).optional().describe("New client name"),
        is_archived: coerceBoolean.optional().describe("Archive (true) or unarchive (false)"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      if (params.name === undefined && params.is_archived === undefined) {
        return {
          content: [{ type: "text", text: "Nothing to update: provide name and/or is_archived." }],
          isError: true,
        };
      }

      // The API requires `name` on every update and has no single-client endpoint
      let name = params.name;
      if (name === undefined) {
        const client = await findClient(params.id);
        if (!client) {
          return {
            content: [
              {
                type: "text",
                text: `Client ${params.id} not found. Use solidtime_list_clients with archived=all to find valid IDs.`,
              },
            ],
            isError: true,
          };
        }
        name = client.name;
      }

      const body: Record<string, unknown> = { name };
      if (params.is_archived !== undefined) body.is_archived = params.is_archived;

      const result = await api.put<{ data: Client }>(API_PATHS.client(orgId, params.id), body);
      return {
        content: [{ type: "text", text: `Client updated.\n\n${formatClient(result.data)}` }],
      };
    }
  );

  server.registerTool(
    "solidtime_delete_client",
    {
      title: "Delete Client",
      description:
        "Permanently delete a client. Fails if the client still has projects; reassign or delete them first. This cannot be undone.",
      inputSchema: {
        id: z.string().uuid().describe("Client UUID to delete"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      await api.delete(API_PATHS.client(orgId, params.id));
      return { content: [{ type: "text", text: `Client ${params.id} deleted.` }] };
    }
  );
}

function formatClient(c: Client): string {
  return `ID: ${c.id}\nName: ${c.name}\nArchived: ${c.is_archived ? "Yes" : "No"}`;
}

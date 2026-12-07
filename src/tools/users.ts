import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { API_PATHS } from "../constants.js";
import type { ToolContext } from "../context.js";
import type { User } from "../types.js";

export function registerUserTools(server: McpServer, ctx: ToolContext) {
  server.registerTool(
    "solidtime_get_current_user",
    {
      title: "Get Current User",
      description:
        "Get the current user profile including name, email, timezone, role, and the resolved member_id for this organization.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async () => {
      const response = await ctx.api.get<{ data: User }>(API_PATHS.me);
      const user = response.data;
      const text = [
        `Name: ${user.name}`,
        `Email: ${user.email}`,
        `Timezone: ${user.timezone}`,
        `Week starts: ${user.week_start}`,
        `Organization ID: ${ctx.orgId}`,
        `Role: ${ctx.role}`,
        `Currency: ${ctx.currency}`,
        `Member ID: ${ctx.memberId}`,
      ].join("\n");

      return { content: [{ type: "text", text }] };
    }
  );
}

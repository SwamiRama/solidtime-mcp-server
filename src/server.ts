import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "./api-client.js";
import { API_PATHS } from "./constants.js";
import type { ToolContext } from "./context.js";
import { registerUserTools } from "./tools/users.js";
import { registerTimeEntryTools } from "./tools/time-entries.js";
import { registerProjectTools } from "./tools/projects.js";
import { registerClientTools } from "./tools/clients.js";
import { registerTagTools } from "./tools/tags.js";
import { registerTaskTools } from "./tools/tasks.js";
import type { User, PersonalMembership } from "./types.js";

export const SERVER_VERSION = "1.1.0";

interface ServerConfig {
  apiToken: string;
  organizationId: string;
  apiUrl?: string;
}

export async function createServer(config: ServerConfig) {
  const api = new ApiClient(config.apiUrl, config.apiToken);
  const orgId = config.organizationId;

  // Resolve the member_id for this organization. /users/me/memberships works for every
  // role (the members list needs `members:view`, which employees do not have) and is
  // not paginated.
  const userResponse = await api.get<{ data: User }>(API_PATHS.me);
  const user = userResponse.data;
  const membershipsResponse = await api.get<{ data: PersonalMembership[] }>(
    API_PATHS.myMemberships
  );
  const memberships = membershipsResponse.data ?? [];
  const membership = memberships.find((m) => m.organization.id === orgId);

  if (!membership) {
    const available = memberships
      .map((m) => `${m.organization.name} (${m.organization.id})`)
      .join(", ");
    throw new Error(
      `User ${user.email} is not a member of organization ${orgId}. ` +
        (available
          ? `Available organizations: ${available}. Set SOLIDTIME_ORGANIZATION_ID to one of these IDs.`
          : "The user has no organization memberships.")
    );
  }

  const ctx: ToolContext = {
    api,
    orgId,
    memberId: membership.id,
    role: membership.role,
    currency: membership.organization.currency || "EUR",
  };

  console.error(
    `SolidTime MCP: Authenticated as ${user.name} (${user.email}), ` +
      `${membership.role} of "${membership.organization.name}", member ${ctx.memberId}`
  );

  const server = new McpServer({
    name: "solidtime",
    version: SERVER_VERSION,
  });

  registerUserTools(server, ctx);
  registerTimeEntryTools(server, ctx);
  registerProjectTools(server, ctx);
  registerClientTools(server, ctx);
  registerTagTools(server, ctx);
  registerTaskTools(server, ctx);

  return server;
}

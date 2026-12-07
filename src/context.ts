import type { ApiClient } from "./api-client.js";

/** Everything the tools need, resolved once at startup. */
export interface ToolContext {
  api: ApiClient;
  orgId: string;
  memberId: string;
  /** Organization role of the authenticated user (owner, admin, manager, employee, ...). */
  role: string;
  /** ISO 4217 currency code of the organization. */
  currency: string;
}

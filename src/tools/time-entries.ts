import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  API_PATHS,
  GROUP_BY_VALUES,
  PAGINATION,
  TAG_MATCH_TYPES,
  TIME_ENTRY_TYPES,
} from "../constants.js";
import type { ToolContext } from "../context.js";
import { coerceBoolean, coerceUuidArray, nullableUuid, utcDateTime } from "../schemas.js";
import { formatDuration, formatCurrency, formatDateTime, nowUTC } from "../formatting.js";
import type {
  TimeEntry,
  TimeEntryListResponse,
  TimeEntryReport,
  TimeEntryReportGroup,
} from "../types.js";

/** Filters shared by the list and report endpoints. */
const sharedFilterSchema = {
  start: utcDateTime
    .optional()
    .describe("Only entries starting at or after this datetime (e.g. 2026-03-01T00:00:00Z)"),
  end: utcDateTime
    .optional()
    .describe("Only entries starting before this datetime (e.g. 2026-04-01T00:00:00Z)"),
  billable: z.enum(["true", "false"]).optional().describe("Filter by billable status"),
  type: z.enum(TIME_ENTRY_TYPES).optional().describe("Filter by entry type: work or break"),
  project_ids: coerceUuidArray.optional().describe("Filter by project UUIDs (OR combined)"),
  client_ids: coerceUuidArray.optional().describe("Filter by client UUIDs (OR combined)"),
  task_ids: coerceUuidArray.optional().describe("Filter by task UUIDs (OR combined)"),
  tag_ids: coerceUuidArray.optional().describe("Filter by tag UUIDs"),
  tag_match_type: z
    .enum(TAG_MATCH_TYPES)
    .optional()
    .describe(
      "How tag_ids is applied: contains (default, entries having any of the tags) or not_contains (entries having none of them)"
    ),
  member_ids: coerceUuidArray
    .optional()
    .describe(
      "Filter by member UUIDs. Implies all_members. Requires manager/admin/owner role unless it is only your own member ID"
    ),
  all_members: coerceBoolean
    .optional()
    .describe(
      "Include time entries of every member instead of only yours (default false). Requires manager/admin/owner role"
    ),
};

type SharedFilters = {
  start?: string;
  end?: string;
  billable?: "true" | "false";
  type?: (typeof TIME_ENTRY_TYPES)[number];
  project_ids?: string[];
  client_ids?: string[];
  task_ids?: string[];
  tag_ids?: string[];
  tag_match_type?: (typeof TAG_MATCH_TYPES)[number];
  member_ids?: string[];
  all_members?: boolean;
};

function appendArray(query: URLSearchParams, key: string, values: string[] | undefined) {
  values?.forEach((value) => query.append(`${key}[]`, value));
}

/** Build the query string for the shared filters. Array filters use `key[]=value`. */
function buildFilterQuery(params: SharedFilters, memberId: string): URLSearchParams {
  const query = new URLSearchParams();
  if (params.start) query.set("start", params.start);
  if (params.end) query.set("end", params.end);
  if (params.billable) query.set("billable", params.billable);
  if (params.type) query.set("type", params.type);
  appendArray(query, "project_ids", params.project_ids);
  appendArray(query, "client_ids", params.client_ids);
  appendArray(query, "task_ids", params.task_ids);
  appendArray(query, "tag_ids", params.tag_ids);
  if (params.tag_match_type) query.set("tag_match_type", params.tag_match_type);

  // Without member_id the API returns every member's entries (and needs time-entries:view:all),
  // so scope to the authenticated member unless the caller explicitly asks for more.
  if (params.member_ids && params.member_ids.length > 0) {
    appendArray(query, "member_ids", params.member_ids);
  } else if (!params.all_members) {
    query.set("member_id", memberId);
  }
  return query;
}

export function registerTimeEntryTools(server: McpServer, ctx: ToolContext) {
  const { api, orgId } = ctx;

  async function getActiveTimer(): Promise<TimeEntry | null> {
    const response = await api.getOrNull<{ data: TimeEntry }>(API_PATHS.activeTimer);
    return response?.data ?? null;
  }

  function otherOrgNotice(entry: TimeEntry): string {
    return (
      `The running timer belongs to another organization (${entry.organization_id}), ` +
      `not the configured one (${orgId}). Stop it from SolidTime or from an MCP server configured for that organization.`
    );
  }

  // --- Get Active Timer ---
  server.registerTool(
    "solidtime_get_active_timer",
    {
      title: "Get Active Timer",
      description:
        "Get the currently running timer of the authenticated user, or report that none is active.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async () => {
      const entry = await getActiveTimer();
      if (!entry) {
        return { content: [{ type: "text", text: "No active timer." }] };
      }
      const notice =
        entry.organization_id && entry.organization_id !== orgId
          ? `\n\nNote: ${otherOrgNotice(entry)}`
          : "";
      return { content: [{ type: "text", text: formatTimeEntry(entry) + notice }] };
    }
  );

  // --- Start Timer ---
  server.registerTool(
    "solidtime_start_timer",
    {
      title: "Start Timer",
      description:
        "Start a new running timer. Checks for an existing active timer first (only one can run at a time, across all organizations). Use solidtime_stop_timer to stop it later.",
      inputSchema: {
        project_id: z.string().uuid().optional().describe("Project UUID"),
        task_id: z
          .string()
          .uuid()
          .optional()
          .describe("Task UUID (requires project_id of the task's project)"),
        description: z.string().max(5000).optional().describe("What you're working on"),
        billable: coerceBoolean
          .optional()
          .describe(
            "Whether this time is billable (default false; it is not derived from the project)"
          ),
        tag_ids: coerceUuidArray.optional().describe("Array of tag UUIDs to attach"),
        type: z
          .enum(TIME_ENTRY_TYPES)
          .optional()
          .describe(
            "work (default) or break. Breaks cannot have project, task, tags or be billable, and must be enabled for the organization"
          ),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (params) => {
      const existing = await getActiveTimer();
      if (existing) {
        const where =
          existing.organization_id && existing.organization_id !== orgId
            ? ` in another organization (${existing.organization_id})`
            : "";
        return {
          content: [
            {
              type: "text",
              text: `A timer is already running${where} (started ${formatDateTime(existing.start)}). Stop it first with solidtime_stop_timer.\n\n${formatTimeEntry(existing)}`,
            },
          ],
        };
      }

      const body: Record<string, unknown> = {
        member_id: ctx.memberId,
        start: nowUTC(),
        billable: params.billable ?? false,
      };
      if (params.project_id) body.project_id = params.project_id;
      if (params.task_id) body.task_id = params.task_id;
      if (params.description) body.description = params.description;
      if (params.tag_ids) body.tags = params.tag_ids;
      if (params.type) body.type = params.type;

      const result = await api.post<{ data: TimeEntry }>(API_PATHS.timeEntries(orgId), body);
      return {
        content: [{ type: "text", text: `Timer started.\n\n${formatTimeEntry(result.data)}` }],
      };
    }
  );

  // --- Stop Timer ---
  server.registerTool(
    "solidtime_stop_timer",
    {
      title: "Stop Timer",
      description: "Stop the currently running timer by setting its end time to now.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async () => {
      const existing = await getActiveTimer();
      if (!existing) {
        return { content: [{ type: "text", text: "No active timer to stop." }] };
      }
      if (existing.organization_id && existing.organization_id !== orgId) {
        return {
          content: [
            { type: "text", text: `${otherOrgNotice(existing)}\n\n${formatTimeEntry(existing)}` },
          ],
        };
      }

      const result = await api.put<{ data: TimeEntry }>(API_PATHS.timeEntry(orgId, existing.id), {
        end: nowUTC(),
      });
      return {
        content: [{ type: "text", text: `Timer stopped.\n\n${formatTimeEntry(result.data)}` }],
      };
    }
  );

  // --- List Time Entries ---
  server.registerTool(
    "solidtime_list_time_entries",
    {
      title: "List Time Entries",
      description:
        "List time entries with optional filters, newest first. By default only your own entries are returned; set all_members=true or member_ids to see other members (manager/admin/owner only). Use limit/offset for pagination.",
      inputSchema: {
        ...sharedFilterSchema,
        active: z
          .enum(["true", "false"])
          .optional()
          .describe("Filter by running (true) or finished (false)"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(PAGINATION.maxLimit)
          .optional()
          .describe(
            `Number of entries to return (1-${PAGINATION.maxLimit}, default ${PAGINATION.defaultLimit})`
          ),
        offset: z.number().int().min(0).optional().describe("Offset for pagination (default 0)"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      const query = buildFilterQuery(params, ctx.memberId);
      if (params.active) query.set("active", params.active);

      const limit = params.limit ?? PAGINATION.defaultLimit;
      const offset = params.offset ?? 0;
      query.set("limit", String(limit));
      query.set("offset", String(offset));

      const path = `${API_PATHS.timeEntries(orgId)}?${query.toString()}`;
      const result = await api.get<TimeEntryListResponse>(path);

      const entries = result.data ?? [];
      if (entries.length === 0) {
        return { content: [{ type: "text", text: "No time entries found." }] };
      }

      const total = result.meta?.total;
      const shownUntil = offset + entries.length;
      const hasMore = total !== undefined ? shownUntil < total : entries.length === limit;

      const header =
        total !== undefined
          ? `Showing ${offset + 1}-${shownUntil} of ${total} time entries:\n`
          : `Found ${entries.length} time entries:\n`;
      const lines = entries.map((e, i) => `${i + 1 + offset}. ${formatTimeEntry(e)}\n`);
      lines.unshift(header);
      if (hasMore) {
        lines.push(
          `--- More entries available. Use offset=${shownUntil} to see the next page. ---`
        );
      }

      return { content: [{ type: "text", text: lines.join("\n") }] };
    }
  );

  // --- Create Time Entry ---
  server.registerTool(
    "solidtime_create_time_entry",
    {
      title: "Create Time Entry",
      description:
        "Create a completed time entry with start and end times. For running timers, use solidtime_start_timer instead.",
      inputSchema: {
        start: utcDateTime.describe("Start time with timezone (e.g. 2026-03-03T09:00:00Z)"),
        end: utcDateTime.describe("End time with timezone (e.g. 2026-03-03T10:30:00Z)"),
        project_id: z.string().uuid().optional().describe("Project UUID"),
        task_id: z
          .string()
          .uuid()
          .optional()
          .describe("Task UUID (requires project_id of the task's project)"),
        description: z.string().max(5000).optional().describe("What was done"),
        billable: coerceBoolean
          .optional()
          .describe(
            "Whether this time is billable (default false; it is not derived from the project)"
          ),
        tag_ids: coerceUuidArray.optional().describe("Array of tag UUIDs to attach"),
        type: z
          .enum(TIME_ENTRY_TYPES)
          .optional()
          .describe(
            "work (default) or break. Breaks cannot have project, task, tags or be billable"
          ),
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
        member_id: ctx.memberId,
        start: params.start,
        end: params.end,
        billable: params.billable ?? false,
      };
      if (params.project_id) body.project_id = params.project_id;
      if (params.task_id) body.task_id = params.task_id;
      if (params.description) body.description = params.description;
      if (params.tag_ids) body.tags = params.tag_ids;
      if (params.type) body.type = params.type;

      const result = await api.post<{ data: TimeEntry }>(API_PATHS.timeEntries(orgId), body);
      return {
        content: [{ type: "text", text: `Time entry created.\n\n${formatTimeEntry(result.data)}` }],
      };
    }
  );

  // --- Update Time Entry ---
  server.registerTool(
    "solidtime_update_time_entry",
    {
      title: "Update Time Entry",
      description: "Update an existing time entry. Only provided fields will be changed.",
      inputSchema: {
        id: z.string().uuid().describe("Time entry UUID to update"),
        start: utcDateTime.optional().describe("New start time with timezone"),
        end: utcDateTime.optional().describe("New end time with timezone"),
        project_id: nullableUuid
          .optional()
          .describe("New project UUID, or null to remove the project"),
        task_id: nullableUuid.optional().describe("New task UUID, or null to remove the task"),
        description: z.string().max(5000).optional().describe("New description"),
        billable: coerceBoolean.optional().describe("New billable status"),
        tag_ids: coerceUuidArray.optional().describe("New tag UUIDs (replaces existing tags)"),
        type: z.enum(TIME_ENTRY_TYPES).optional().describe("Change entry type: work or break"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      const body: Record<string, unknown> = {};
      if (params.start !== undefined) body.start = params.start;
      if (params.end !== undefined) body.end = params.end;
      if (params.project_id !== undefined) body.project_id = params.project_id;
      if (params.task_id !== undefined) body.task_id = params.task_id;
      if (params.description !== undefined) body.description = params.description;
      if (params.billable !== undefined) body.billable = params.billable;
      if (params.tag_ids !== undefined) body.tags = params.tag_ids;
      if (params.type !== undefined) body.type = params.type;

      const result = await api.put<{ data: TimeEntry }>(
        API_PATHS.timeEntry(orgId, params.id),
        body
      );
      return {
        content: [{ type: "text", text: `Time entry updated.\n\n${formatTimeEntry(result.data)}` }],
      };
    }
  );

  // --- Delete Time Entry ---
  server.registerTool(
    "solidtime_delete_time_entry",
    {
      title: "Delete Time Entry",
      description: "Permanently delete a time entry. This cannot be undone.",
      inputSchema: {
        id: z.string().uuid().describe("Time entry UUID to delete"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      await api.delete(API_PATHS.timeEntry(orgId, params.id));
      return { content: [{ type: "text", text: `Time entry ${params.id} deleted.` }] };
    }
  );

  // --- Time Entry Report ---
  server.registerTool(
    "solidtime_get_time_entry_report",
    {
      title: "Time Entry Report",
      description:
        "Get aggregated time (and cost, if you may see billable rates) grouped by a dimension (day, week, month, year, project, client, task, user, billable, description, tag, type), with an optional sub-grouping. Group keys are IDs; resolve them with the list tools. By default only your own entries are included; set all_members=true or member_ids for team reports (manager/admin/owner only).",
      inputSchema: {
        group_by: z.enum(GROUP_BY_VALUES).describe("Primary grouping dimension"),
        sub_group: z.enum(GROUP_BY_VALUES).optional().describe("Secondary grouping dimension"),
        ...sharedFilterSchema,
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      const query = buildFilterQuery(params, ctx.memberId);
      query.set("group", params.group_by);
      if (params.sub_group) query.set("sub_group", params.sub_group);

      const path = `${API_PATHS.timeEntryReport(orgId)}?${query.toString()}`;
      const response = await api.get<{ data: TimeEntryReport }>(path);
      const result = response.data;

      if (!result.grouped_data || result.grouped_data.length === 0) {
        return { content: [{ type: "text", text: "No data for this report." }] };
      }

      const formatGroup = (group: TimeEntryReportGroup, indent: string) => {
        const key = group.key ?? "(none)";
        return `${indent}${key}: ${formatDuration(group.seconds)}${formatCost(group.cost)}`;
      };
      const formatCost = (cost: number | null) =>
        cost !== null && cost > 0 ? ` (${formatCurrency(cost, ctx.currency)})` : "";

      const lines = [`Report grouped by: ${result.grouped_type ?? params.group_by}`];
      lines.push(`Total: ${formatDuration(result.seconds)}${formatCost(result.cost)}\n`);
      for (const group of result.grouped_data) {
        lines.push(formatGroup(group, ""));
        for (const sub of group.grouped_data ?? []) {
          lines.push(formatGroup(sub, "  "));
        }
      }

      return { content: [{ type: "text", text: lines.join("\n") }] };
    }
  );
}

function formatTimeEntry(entry: TimeEntry): string {
  const parts: string[] = [`ID: ${entry.id}`];
  if (entry.type === "break") parts.push("Type: break");
  if (entry.description) parts.push(`Description: ${entry.description}`);
  parts.push(`Start: ${formatDateTime(entry.start)}`);
  if (entry.end) {
    parts.push(`End: ${formatDateTime(entry.end)}`);
    if (entry.duration !== null && entry.duration !== undefined) {
      parts.push(`Duration: ${formatDuration(entry.duration)}`);
    }
  } else {
    const elapsed = Math.max(0, Math.floor((Date.now() - Date.parse(entry.start)) / 1000));
    parts.push(`Status: RUNNING (${formatDuration(elapsed)} so far)`);
  }
  parts.push(`Billable: ${entry.billable ? "Yes" : "No"}`);
  if (entry.project_id) parts.push(`Project ID: ${entry.project_id}`);
  if (entry.task_id) parts.push(`Task ID: ${entry.task_id}`);
  if (entry.tags && entry.tags.length > 0) parts.push(`Tags: ${entry.tags.join(", ")}`);
  return parts.join("\n");
}

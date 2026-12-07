import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { API_PATHS } from "../constants.js";
import type { ToolContext } from "../context.js";
import { coerceBoolean } from "../schemas.js";
import { formatDuration } from "../formatting.js";
import type { Task } from "../types.js";

export function registerTaskTools(server: McpServer, ctx: ToolContext) {
  const { api, orgId } = ctx;

  /** There is no single-task endpoint, so look the task up in the (paginated) list. */
  async function findTask(id: string, projectId?: string): Promise<Task | undefined> {
    const query = new URLSearchParams({ done: "all" });
    if (projectId) query.set("project_id", projectId);
    const tasks = await api.getAllPages<Task>(API_PATHS.tasks(orgId), query);
    return tasks.find((t) => t.id === id);
  }

  server.registerTool(
    "solidtime_list_tasks",
    {
      title: "List Tasks",
      description:
        "List tasks (all pages). Optionally filter by project. By default only open (not done) tasks are returned.",
      inputSchema: {
        project_id: z.string().uuid().optional().describe("Filter by project UUID"),
        done: z
          .enum(["true", "false", "all"])
          .optional()
          .describe("Done filter: false (default, open only), true (done only) or all"),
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
      if (params.project_id) query.set("project_id", params.project_id);
      if (params.done) query.set("done", params.done);

      const tasks = await api.getAllPages<Task>(API_PATHS.tasks(orgId), query);
      if (tasks.length === 0) {
        return { content: [{ type: "text", text: "No tasks found." }] };
      }

      const lines = tasks.map((t) => formatTask(t));
      lines.unshift(`Found ${tasks.length} tasks:\n`);
      return { content: [{ type: "text", text: lines.join("\n\n") }] };
    }
  );

  server.registerTool(
    "solidtime_create_task",
    {
      title: "Create Task",
      description: "Create a new task within a project. The name must be unique per project.",
      inputSchema: {
        name: z.string().min(1).max(255).describe("Task name"),
        project_id: z.string().uuid().describe("Project UUID this task belongs to"),
        estimated_time: z.number().int().min(0).optional().describe("Estimated time in seconds"),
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
        project_id: params.project_id,
      };
      if (params.estimated_time !== undefined) body.estimated_time = params.estimated_time;

      const result = await api.post<{ data: Task }>(API_PATHS.tasks(orgId), body);
      return {
        content: [{ type: "text", text: `Task created.\n\n${formatTask(result.data)}` }],
      };
    }
  );

  server.registerTool(
    "solidtime_update_task",
    {
      title: "Update Task",
      description:
        "Update a task's name, done status, or estimated time. Only provided fields will be changed.",
      inputSchema: {
        id: z.string().uuid().describe("Task UUID to update"),
        name: z.string().min(1).max(255).optional().describe("New task name"),
        is_done: coerceBoolean.optional().describe("Mark task as done or not done"),
        estimated_time: z
          .number()
          .int()
          .min(0)
          .nullable()
          .optional()
          .describe("New estimated time in seconds, or null to remove it"),
        project_id: z
          .string()
          .uuid()
          .optional()
          .describe(
            "Project UUID of the task. Optional; speeds up the lookup when name is not provided"
          ),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      // The API requires `name` on every update, so look up the current one if not given
      let name = params.name;
      if (name === undefined) {
        const task = await findTask(params.id, params.project_id);
        if (!task) {
          return {
            content: [
              {
                type: "text",
                text: `Task ${params.id} not found. Use solidtime_list_tasks with done=all to find valid IDs.`,
              },
            ],
            isError: true,
          };
        }
        name = task.name;
      }

      const body: Record<string, unknown> = { name };
      if (params.is_done !== undefined) body.is_done = params.is_done;
      if (params.estimated_time !== undefined) body.estimated_time = params.estimated_time;

      const result = await api.put<{ data: Task }>(API_PATHS.task(orgId, params.id), body);
      return {
        content: [{ type: "text", text: `Task updated.\n\n${formatTask(result.data)}` }],
      };
    }
  );

  server.registerTool(
    "solidtime_delete_task",
    {
      title: "Delete Task",
      description:
        "Permanently delete a task. Fails if time entries still reference it. This cannot be undone.",
      inputSchema: {
        id: z.string().uuid().describe("Task UUID to delete"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params) => {
      await api.delete(API_PATHS.task(orgId, params.id));
      return { content: [{ type: "text", text: `Task ${params.id} deleted.` }] };
    }
  );
}

function formatTask(t: Task): string {
  const parts = [
    `ID: ${t.id}`,
    `Name: ${t.name}`,
    `Done: ${t.is_done ? "Yes" : "No"}`,
    `Project ID: ${t.project_id}`,
  ];
  if (t.estimated_time !== null) parts.push(`Estimated: ${formatDuration(t.estimated_time)}`);
  if (t.spent_time > 0) parts.push(`Spent: ${formatDuration(t.spent_time)}`);
  return parts.join("\n");
}

# solidtime-mcp-server

[![CI](https://github.com/SwamiRama/solidtime-mcp-server/actions/workflows/ci.yml/badge.svg)](https://github.com/SwamiRama/solidtime-mcp-server/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm](https://img.shields.io/npm/v/solidtime-mcp-server)](https://www.npmjs.com/package/solidtime-mcp-server)

MCP server for [SolidTime](https://www.solidtime.io/) — the open-source time tracking app. Start/stop timers, manage time entries, projects, clients, tags, and tasks directly from Claude, Cursor, or any MCP-compatible client.

## Features

- **25 tools** covering time entries, projects, clients, tags, tasks, and user info
- **Start/stop timers** with automatic active-timer detection
- **Aggregated reports** grouped by day, week, project, client, type, and more, with totals in your organization's currency
- **Auto member_id resolution** — no manual configuration needed, works for every role (including employees)
- **Breaks** — track and filter `work` vs `break` entries
- **Full pagination** — list tools return every page, not just the first 15 items
- **Flexible datetimes** — any ISO 8601 datetime with timezone is normalized to UTC
- **Actionable error messages** — every error tells you what to do next
- **Zero external dependencies** beyond the MCP SDK (uses native `fetch`)
- Works with self-hosted SolidTime instances and the hosted version

## Quick Start

### Using npx (no install)

```bash
npx solidtime-mcp-server
```

### Install globally

```bash
npm install -g solidtime-mcp-server
```

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `SOLIDTIME_API_TOKEN` | Yes | — | Your SolidTime API token |
| `SOLIDTIME_ORGANIZATION_ID` | Yes | — | Your organization UUID |
| `SOLIDTIME_API_URL` | No | `https://app.solidtime.io` | Base URL for self-hosted instances |

Get your API token from **SolidTime > Settings > API**.

## Claude Desktop Configuration

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "solidtime": {
      "command": "npx",
      "args": ["-y", "solidtime-mcp-server"],
      "env": {
        "SOLIDTIME_API_TOKEN": "your-token-here",
        "SOLIDTIME_ORGANIZATION_ID": "your-org-uuid-here",
        "SOLIDTIME_API_URL": "https://your-instance.example.com"
      }
    }
  }
}
```

## Claude Code Configuration

Add to your `.mcp.json`:

```json
{
  "mcpServers": {
    "solidtime": {
      "command": "npx",
      "args": ["-y", "solidtime-mcp-server"],
      "env": {
        "SOLIDTIME_API_TOKEN": "your-token-here",
        "SOLIDTIME_ORGANIZATION_ID": "your-org-uuid-here",
        "SOLIDTIME_API_URL": "https://your-instance.example.com"
      }
    }
  }
}
```

## Tools

### Time Entries (8 tools)

| Tool | Description |
|------|-------------|
| `solidtime_start_timer` | Start a running timer (checks for existing active timer first; supports breaks) |
| `solidtime_stop_timer` | Stop the active timer |
| `solidtime_get_active_timer` | Get the currently running timer |
| `solidtime_list_time_entries` | List entries with filters (date range, project, client, task, tags, billable, type, members) |
| `solidtime_create_time_entry` | Create a completed entry (work or break) with start and end times |
| `solidtime_update_time_entry` | Update any field on an existing entry |
| `solidtime_delete_time_entry` | Permanently delete an entry |
| `solidtime_get_time_entry_report` | Aggregated report by day/week/month/project/client/type/etc. |

### Projects (4 tools)

| Tool | Description |
|------|-------------|
| `solidtime_list_projects` | List all projects (archived: false/true/all) |
| `solidtime_create_project` | Create a project with name, color, billable rate, optional client, public flag |
| `solidtime_update_project` | Update project fields (including archive, public flag, removing the client) |
| `solidtime_delete_project` | Permanently delete a project |

### Clients (4 tools)

| Tool | Description |
|------|-------------|
| `solidtime_list_clients` | List all clients (archived: false/true/all) |
| `solidtime_create_client` | Create a client |
| `solidtime_update_client` | Rename and/or archive a client |
| `solidtime_delete_client` | Delete a client without projects |

### Tags (4 tools)

| Tool | Description |
|------|-------------|
| `solidtime_list_tags` | List all tags |
| `solidtime_create_tag` | Create a tag |
| `solidtime_update_tag` | Update a tag's name |
| `solidtime_delete_tag` | Delete a tag not used by any time entry |

### Tasks (4 tools)

| Tool | Description |
|------|-------------|
| `solidtime_list_tasks` | List tasks (filter by project; done: false/true/all) |
| `solidtime_create_task` | Create a task within a project |
| `solidtime_update_task` | Update task name, done status, or estimated time |
| `solidtime_delete_task` | Delete a task without time entries |

### Users (1 tool)

| Tool | Description |
|------|-------------|
| `solidtime_get_current_user` | Get your user profile, role, currency, and resolved member ID |

### Whose time entries?

`solidtime_list_time_entries` and `solidtime_get_time_entry_report` return **only your own** time entries by default. Pass `all_members: true` (or `member_ids`) to include other members; the SolidTime API only allows this for managers, admins and owners.

## Usage Examples

**Start tracking time:**
> "Start a timer for the website redesign project"

**Log completed work:**
> "Create a time entry for today 9:00-11:30 on the API project, tagged as development"

**Get a weekly report:**
> "Show me a report of this week's hours grouped by project"

**Team report (managers/admins/owners):**
> "How many hours did the whole team log per client last month?"

**Check what's running:**
> "Is there a timer running?"

## Troubleshooting

### "Authentication failed"
Your `SOLIDTIME_API_TOKEN` is invalid or expired. Generate a new one in SolidTime under Settings > API.

### "Permission denied"
Your role in the organization does not allow that action. For example, employees can only see their own time entries, so `all_members` / `member_ids` and creating projects or clients require a higher role.

### "Cannot reach SolidTime"
Check that `SOLIDTIME_API_URL` is correct and the instance is accessible. For self-hosted: ensure the URL includes the protocol (e.g., `https://solidtime.example.com`).

### "User ... is not a member of organization ..."
The authenticated user is not a member of the configured organization. The error lists the organizations (and their IDs) you belong to; set `SOLIDTIME_ORGANIZATION_ID` to one of them.

## Development

```bash
git clone https://github.com/SwamiRama/solidtime-mcp-server.git
cd solidtime-mcp-server
npm install
npm run dev          # Run with tsx (dev mode)
npm run build        # Compile TypeScript
npm run lint         # ESLint
npm run typecheck    # Type checking
npm run inspector    # Test with MCP Inspector
```

## License

MIT

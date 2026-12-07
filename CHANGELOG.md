# Changelog

## 1.1.0 (2026-12-06)

Revalidated against the current SolidTime API.

### Fixes

- **Time entry and report filters were ignored**: array filters were sent as `filter[project_ids][]`, which the API silently ignores. They are now sent as `project_ids[]`, `client_ids[]`, `task_ids[]`, `tag_ids[]` and `member_ids[]`.
- **Startup failed for employees and in organizations with more than 15 members**: the member ID is now resolved via `/users/me/memberships` instead of the paginated, permission-protected members list.
- **List time entries / reports returned every member's entries** (or a 403 for employees): they are now scoped to your own member by default; use `all_members` or `member_ids` for team data.
- **List tools only returned the first 15 items**: projects, clients, tags and tasks now fetch every page.
- **`solidtime_update_task` failed without `name`**: the current name is looked up automatically.
- **`solidtime_create_project` required a client**: `client_id` is now optional; `solidtime_update_project` can remove the client with `null`.
- Costs are shown in the organization's currency instead of always EUR.
- Running timers show the elapsed time instead of `0s`; stopping a timer that runs in another organization is reported instead of failing with a 404.
- Datetimes with a timezone offset or milliseconds are normalized to the `YYYY-MM-DDTHH:mm:ssZ` format the API requires.

### Features

- Breaks: `type` (`work`/`break`) on start/create/update, `type` filter, and `type` report grouping.
- `tag_match_type` filter (`contains` / `not_contains`), `task_ids` filter on reports, report totals.
- `archived=all` / `done=all` on list tools.
- `is_public` on projects; archiving clients via `solidtime_update_client`.
- New tools: `solidtime_delete_client`, `solidtime_delete_tag`, `solidtime_delete_task`.
- `solidtime_get_current_user` shows role and currency.

## 1.0.0 (2026-03-03)

### Features

- **Time Entries**: Start/stop timers, create/update/delete entries, list with filters, aggregated reports
- **Projects**: List, create, update, delete projects with billable rates and estimates
- **Clients**: List, create, update clients
- **Tags**: List, create, update tags
- **Tasks**: List, create, update tasks with project assignment
- **Users**: Get current user profile with resolved member ID
- **Auto member_id resolution**: No need to manually configure member IDs
- **Actionable error messages**: Every error tells you what to do next
- **MCP annotations**: Read-only, destructive, and idempotent hints for all tools

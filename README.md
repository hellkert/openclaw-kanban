# OpenClaw Kanban Plugin

A Trello-like Kanban board plugin for [OpenClaw](https://github.com/nickarrow/openclaw).

![Kanban Board](https://img.shields.io/badge/OpenClaw-Plugin-ff5c5c)

## Features

- 📋 Multiple boards support
- 🗂️ Drag-and-drop cards between columns
- 🏷️ Card labels (urgent, feature, bug, review, idea)
- 📅 Due dates with overdue highlighting
- 🤖 AI agent tools for task management
- 🌗 Light/dark theme (syncs with OpenClaw)
- 💾 SQLite database storage

## Installation

1. Copy the plugin folder to your OpenClaw extensions directory:
   ```bash
   cp -r openclaw-kanban ~/.openclaw/extensions/kanban
   ```

2. Enable the plugin in your OpenClaw config (`~/.openclaw/openclaw.json`):
   ```json
   {
     "plugins": {
       "entries": {
         "kanban": {
           "enabled": true,
           "config": {
             "dbPath": "~/.openclaw/kanban.db"
           }
         }
       }
     }
   }
   ```

3. Restart the OpenClaw gateway:
   ```bash
   openclaw gateway restart
   ```

4. Access the board at: `http://localhost:4440/kanban`

## Agent Tools

The plugin registers these tools for AI agent use:

| Tool | Description |
|------|-------------|
| `kanban_list_boards` | List all Kanban boards |
| `kanban_list_cards` | List cards (optionally by column) |
| `kanban_add_card` | Create a new card |
| `kanban_move_card` | Move a card to another column |
| `kanban_update_card` | Update card details |
| `kanban_delete_card` | Delete a card |

## Configuration

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `dbPath` | string | `~/.openclaw/kanban.db` | Path to SQLite database |

## Development

The plugin consists of:
- `openclaw.plugin.json` - Plugin manifest
- `index.ts` - Main plugin code (HTTP routes + agent tools)
- `db.ts` - SQLite database layer
- `ui/index.html` - Single-page web UI

## License

MIT

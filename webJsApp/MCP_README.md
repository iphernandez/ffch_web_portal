# FFCH WhatsApp MCP server

## Install
1. Back up `webJsApp`, then copy these files over it.
2. In `webJsApp`, run `npm install` (this also updates `package-lock.json`).
3. Check the CLI still works: `node index.js --auto --type convocatoria --test`

## Connect

Claude Desktop: Settings > Developer > Edit Config, add this, then restart the app.

```json
{
  "mcpServers": {
    "ffch-whatsapp": {
      "command": "node",
      "args": ["C:\\Development\\Projects\\ffch_web_portal\\webJsApp\\mcpServer.js"]
    }
  }
}
```

Claude Code:

```
claude mcp add ffch-whatsapp -- node C:\Development\Projects\ffch_web_portal\webJsApp\mcpServer.js
```

## Use
- "Preview this Thursday's convocatoria for the test group."
- "Send it."
- "Who has confirmed for Thursday?"

## Tools
| Tool | What it does |
| --- | --- |
| `preview_message` | Shows the content without sending |
| `send_message` | Sends a previewed convocatoria or convocados message |
| `get_attendance` | Lists yes voters |
| `list_group_members` | Lists group members |
| `disconnect_whatsapp` | Closes the browser session |

## Notes
- The default profile is `TEST`. Ask for FFCH to reach the real group.
- Sends are recorded in `mcp-state.json` (next to `config.json`) to prevent duplicates. Sends made with the CLI are not recorded.
- Disconnect (or quit the MCP client) before running the CLI: both use the same WhatsApp session.
- The first connection may need a QR scan in the Chromium window.

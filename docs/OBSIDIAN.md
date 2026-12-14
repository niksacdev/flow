# Read one note from a running Obsidian vault

Opening a Markdown folder and editing it in Flow requires no plugin or running instance of Obsidian. Use this optional connection when you want the assistant to request a specific note from the vault open in Obsidian Desktop.

## Setup on your Mac

1. Run Flow locally. In Obsidian, start with a disposable test vault and a file named `Projects/Launch.md` with a heading and a few lines of test prose.
2. Review and install Adam Coddington’s [Local REST API with MCP](https://github.com/coddingtonbear/obsidian-local-rest-api) community plugin. Use a version supporting sessionless MCP revision `2026-07-28`. The reference [plugin manifest](https://github.com/coddingtonbear/obsidian-local-rest-api/blob/main/manifest.json) listed version 5.6.0 when checked.
3. In the plugin settings, enable its HTTP server bound only to `127.0.0.1`. Check the port for this vault. The default HTTP endpoint is `http://127.0.0.1:27123/mcp/`. This adapter supports plain HTTP on loopback only. Use a trusted computer and keep the plugin key private. A different local process listening on that port could receive it. The plugin key itself may grant write access to the entire vault.
4. Open **Settings → Obsidian** in Flow. Enable read requests, verify the port and MCP path, then enter the plugin API key and the exact vault-relative note path. Start with headings only.
5. Choose **Preview headings in Settings**. Check the exact destination, tool and file. Cancel once to check the denial path. On a second attempt, approve one read and compare the outline to Obsidian. This preview stays in Settings.
6. Use a local model with tool calling enabled. Ask “What headings are in my selected Obsidian note?” If the model requests a read, review the confirmation. Enable note text separately for requests that need prose. A model may choose to answer without a tool. Check the tool names in Geek mode to see what actually ran.

## Boundaries

- Flow starts disconnected. Typing settings makes no network requests. A confirmation is required for each read. The key and file path stay out of model tool definitions and persistent Flow settings. Disable access to clear the selection and invalidate outstanding tool grants. A read already provided to the assistant can still appear in its answer.
- Calls go directly from the browser to the specified loopback endpoint. The browser may perform a CORS preflight. Flow rejects redirects, cookies and arbitrary URLs. Only a valid JSON response to a single [sessionless tools/call](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) is accepted. See the plugin’s [transport tests](https://github.com/coddingtonbear/obsidian-local-rest-api/blob/main/src/mcpEndpoint.test.ts) and [tool definitions](https://github.com/coddingtonbear/obsidian-local-rest-api/blob/main/src/mcpHandler.ts).
- The model has no filename parameter. The app maps `obsidian_note_outline` to `vault_get_document_map`, and the optional `obsidian_read_note` to `vault_read`. Each gets just the configured path. No enumeration, search, writes, arbitrary commands, or automatic secondary reads.
- The plugin may return the whole note, frontmatter and link metadata to the client for a text read. Flow forwards up to 6,000 characters of headings or prose to the local model after excluding separate metadata and ordinary leading YAML frontmatter. Treat the selected file as sensitive, including embedded references and comments. Responses above 1 MiB are refused.
- If a read fails, confirm the file and port belong to the intended open vault, check local network permission, and verify the plugin supports sessionless MCP and browser CORS. Older sessionful or SSE-only servers will fail. Use the standalone folder workflow if direct MCP is unavailable.

[Automated fixtures](../tests/obsidian.test.ts) simulate the browser confirmation and the plugin response. A live Obsidian plugin on Apple Silicon still needs testing.

# Connect your agent

Claude Code, Codex, Cursor and other agents work with your designs over MCP, the Model Context Protocol. They read a design, draw on the canvas and check their
work, and you see each change at once.

## Connect to blooddesign on your computer

[Start blooddesign](install.md) first. It needs no key and no login.

| Agent | What to do |
|---|---|
| Claude Code | Run `claude mcp add --transport http blooddesign http://localhost:8080/mcp` in a terminal. |
| Codex | Run `codex mcp add blooddesign --url http://localhost:8080/mcp` in a terminal. |
| Cursor, VS Code and others | Add the server below to the MCP settings of the editor. |

```json
{ "mcpServers": { "blooddesign": { "url": "http://localhost:8080/mcp" } } }
```

If you use another port, change it in the address.

## Connect to a server

1. On the home page, open **Settings**, and then **MCP and keys**.
2. Copy the line for your agent, and run it in a terminal.
3. Log in when the agent asks for it. In Claude Code, type `/mcp` first.
4. Choose the workspace that the agent may work in.

Claude and ChatGPT on the web work too: add the address of the server, which ends in `/mcp`, as a connector in their settings.

An agent that cannot log in, such as a script, needs a key: click **New key** on the same page. The key is shown once, so copy it to a safe place.

## Check the connection

Ask your agent: "List my designs in blooddesign." It answers with their names.

Then give it a task and the address of a design, for example: "Add a screen for lost tickets to http://localhost:8080/d/…, in the style of the others."

## See what the agent does

An agent has a cursor with its name, and an outline around the layers that it changes. Click the faces in the top bar and then **Follow** to go along with its work.

To take back what it did, [undo the changes of an agent](versions.md#undo-the-changes-of-an-agent).

## Next steps

- [Tools for agents](tools.md) lists what an agent can do.
- [Skills and principles](skills.md) tell agents how you want them to design.

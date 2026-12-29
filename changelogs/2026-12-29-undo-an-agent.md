# Undo what an agent did

29 December 2026

Everything that an agent changed in one turn can be undone at once.

- An answer of the agent in the chat has **Undo changes** below it.
- **Versions** lists the turns of all agents under **Changes by agents**, also of those that work over MCP. Each has **Undo**.
- What people changed since then stays, and a message says how many changes that are.
- **Ctrl Z** brings the changes of the agent back.

Agents can also ask for a picture with numbers: `look` with `marks` puts a number on each layer, and lists the id, the name and
the place of each. An agent then knows which layer it sees.

![A card with an outline and a number on each of its layers](pictures/numbered-layers.png)

**Good to know**: A turn of an agent over MCP ends when it changes nothing for two minutes. A design keeps its last 20 turns.
Turns from before this version are not in the list.

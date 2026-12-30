# Work with an agent

Ask an AI model to draw or change a design from inside the editor. It works on the same layers as you.

You can also use an agent that you have already. For Claude Code, Codex and Cursor, see [Connect your agent](connect-agent.md).

## Connect a model

1. On the home page, open **Settings**, and then **AI models**.
2. Under **Who runs it**, choose Anthropic, OpenAI, Google Gemini, OpenRouter, Mistral, Ollama or **Custom**.
3. Enter the model ID and your API key.
4. Select **Supports images** if the model can see images. It can then look at its own work.
5. Click **Add**.

**Custom** takes the address of any API that works like that of OpenAI, also of a model on your own computer. You pay the provider of the model, not blooddesign.

## Ask for something

1. Open **Agent** in the panel on the right.
2. Select the layers that you mean, if you want to change something that is there.
3. Write what you want and press Enter.

You can attach a picture, for example a sketch or a screenshot. Type `/` to use a [skill](skills.md).

While it works, you see its cursor on the canvas and can go on with your own work. Click **Stop** to end it.

## Undo its changes

Below an answer, click **Undo changes**. This takes back everything that the agent changed for it. What people changed since then stays.

## Compare several options

1. Right-click a screen and choose **Options to choose from**.
2. Choose how many you want, who draws them, and what may be different: the layout, the look, the words or everything.
3. Say what you want to find out.
4. Open the comparison to see all options side by side. People can vote for the ones they like.
5. Click **Use this one** to put an option in the place of the screen.

The options that you did not choose move to a page of their own.

## Build the design in your project

1. Click **Build** in the top bar.
2. Choose what to build and where: the project that you have, a new React app, a page without a framework, or a game in Godot.
3. Give the task to your coding agent.

The agent reads the design over MCP and writes the code in your project.

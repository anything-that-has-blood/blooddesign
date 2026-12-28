# Design principles for agents

28 December 2026

Agents that draw or build with blooddesign now get a set of design principles over MCP.

- The tool `get_principles` gives them: feedback of buttons, states, layout, phone and desktop, motion, type and colour, and words. Every agent is told to read them before it draws a screen or builds one in code.
- They are in the Library under Rules, as “Design principles”. A rule of your workspace with the same name replaces them.
- The task under “Build it” asks for them too.

The app keeps to them as well:

- Every button that starts something is disabled at once, shows a spinner and says what happens. When it fails, the reason is beside it.
- Open, Play and each screen show that the editor is loading. The home page loads the editor ahead, so that it opens sooner.
- On a phone the panel has the same content as on a desktop: search, all designs, New design and Import.

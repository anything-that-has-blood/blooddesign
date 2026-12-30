# Skills and principles

A skill is a set of instructions for design work that you and your agents can use again. blooddesign comes with a library of skills, and you can add your own.

## Kinds of skills

| Kind | What it does | Example |
|---|---|---|
| Move | Changes what is there | Check the contrast of a screen |
| Piece | Designs something new | A page with prices |
| Look | Sets colours, typefaces and style | A complete set of values |
| Rule | Holds for the whole design | Use only shared values |

## Use a skill

Open **Library** in the panel on the right, search for a skill and click it. Or type `/` in the chat with the agent.

A rule stays on for the design until you turn it off, and holds for all agents that work on it.

## Add your own skill

1. In **Library**, click **Add a skill of your own**.
2. Choose **Write a skill**, or **Open a SKILL.md** to use a file that you have.
3. Say what kind it is, when to use it, and what the agent should do.
4. Click **Save**.

Everybody in the workspace can use it, and connected agents find it.

## Design principles

The principles say how an interface should behave: feedback of buttons, loading and empty states, layout, phone and desktop, motion, type, colour and words. Every
connected agent is told to read them before it designs or builds a screen.

To use your own, write a rule with the name **Design principles**. Agents of your workspace then get yours instead.

## Use skills outside of blooddesign

Save a skill as a file for a coding agent:

```sh
blooddesign skills                      # list the library
blooddesign skill NAME -o .claude/skills   # save one as NAME/SKILL.md
```

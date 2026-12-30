# Tools for agents

These are the tools that an agent gets when you [connect it](connect-agent.md) over MCP. You do not call them yourself. Use this list to know what you can ask for.

Most tools take the id or the address of a design. An agent finds the exact parameters in the description of each tool.

## Read a design

| Tool | What it does |
|---|---|
| `list_designs` | Lists the designs of the workspace, newest first |
| `read_design` | Gives an outline with the id of each layer, or the HTML |
| `find_nodes` | Finds layers by name, text, address or style |
| `get_selection` | Says who has the design open, and what they selected |
| `look` | Takes a picture of a frame or a page. With `marks`, each layer has a number |
| `check` | [Checks](checks.md) contrast, text that does not fit, and spacing |
| `get_code` | Gives a frame as HTML, React or a scene for Godot |

## Draw and change

| Tool | What it does |
|---|---|
| `create_design` | Makes an empty design |
| `draw` | Draws HTML with inline styles as layers |
| `draw_live`, `edit_live` | Make and change a live frame with HTML, CSS and JavaScript |
| `edit_nodes` | Changes styles, text, links and names |
| `move_nodes`, `duplicate_nodes`, `delete_nodes` | Move, copy and delete layers |
| `combine_shapes` | Makes one drawing of several shapes |
| `edit_pages` | Adds, renames or removes a page |
| `add_size` | Adds a [phone or tablet version](sizes.md) |
| `add_image` | Uploads a picture |
| `choose_option` | Puts an option in the place of a screen, after a person chose it |
| `save_version` | Saves a [version](versions.md) |

## Values, components and systems

| Tool | What it does |
|---|---|
| `set_values` | Sets the [shared values](values.md) of a design |
| `make_component` | Makes a [component](components.md) of a frame |
| `use_components` | Brings components of a design system into a design |
| `list_design_systems`, `get_design_system` | List the systems, and give the values, components and rules of one |
| `save_design_system` | Makes a design the source of a system, or publishes a new edition |
| `use_look` | Gives a design the values and rules of a look |

## Skills and rules

| Tool | What it does |
|---|---|
| `get_principles` | Gives the [design principles](skills.md#design-principles) of the workspace |
| `list_skills`, `get_skill` | List the library, and give the text of a skill |
| `save_skill` | Saves a skill in the workspace |
| `use_rules` | Says which rules hold for a design |

## Comments and files

| Tool | What it does |
|---|---|
| `list_comments`, `comment` | List comments, write them, answer and resolve them |
| `import_figma` | Imports a [Figma file](figma.md) |
| `export_designs`, `import_designs` | Save and open [design files](design-files.md) |

## What agents cannot do

- An agent sees only the workspace that you chose when you connected it.
- It cannot invite people, share a link, or restore a version.
- With **Keep to the system**, a design [refuses values](values.md#keep-a-design-in-its-system) that are not in its design system.

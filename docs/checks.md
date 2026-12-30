# Check a design

Checks look for three kinds of problems on the screens of a page: text with too little contrast, text that does not fit, and spacing that is off the
scale. You can correct many of them with one click, or ask an agent to correct them all.

![The Checks panel beside a screen. It shows a text with a contrast of 2.25 to 1 and suggests the colour --text-soft](../changelogs/pictures/checks.png)

## Open the Checks panel

1. Open a design.
2. Click **Checks** in the toolbar. On a phone, tap **…** and then **Checks**.

The panel lists the findings of the current page. On a computer, the number next to the icon is the number of findings, also while the panel is closed.

**Note:** On phones and tablets, and on pages with more than 40 screens, the checks run only while the panel is open.

## Correct a finding

Click a finding to select its layer on the canvas. If several layers have the same problem, click **Next layer** to go through them.

Then choose what to do:

- **Use …** applies the suggested value to all layers of the finding. You can undo it as one step.
- **Ignore** hides the finding for everyone who works on this design. Click **Show again** at the end of the panel to bring back all ignored findings.
- **Ask the agent to correct all** writes a message to the agent, which you can change before you send it. If no model is connected, the button is
  **Copy the task for your agent**: paste the text into your coding agent.

Some findings have no **Use …** button, because the correction is your decision. For example, a text that is too long can become shorter, or its button wider.

The panel updates when the design changes.

## What is checked

### Contrast

The contrast ratio between a text and the colour behind it, as [WCAG 2.2](https://www.w3.org/TR/WCAG22/#contrast-minimum) defines it for level AA:

| Text | Minimum |
|---|---|
| Below 24 px | 4.5 to 1 |
| 24 px and larger, or bold from 18.66 px | 3 to 1 |

If the design has dark values for its colours, each screen is checked in light and in dark mode.

The suggestion is the closest colour of the design that meets the minimum in both modes. If there is none and the design has no dark mode, the suggestion is a
darker or lighter shade of the current colour.

Not checked: text over pictures and gradients, rotated text, and text with an opacity below 60 %, which usually marks something disabled.

### Text that does not fit

- Text that is cut off by the layer around it. Text that ends with “…” on purpose is fine, and so is text in a layer that scrolls.
- Text that extends beyond its box, such as a label that is wider than its button.
- Layers that are wider than the auto layout around them.
- Text that overlaps other text.

### Spacing

Padding and gaps in pixels are compared with a scale: multiples of 4 px, 6 px, and everything up to 4 px. Sizes that the design has as values are always
allowed. To allow 10 px, for example, add a value for it.

A finding also appears when the padding above and below differs by 6 px or less and one of the two is off the scale.

Spacing that was changed only in a copy of a component is not checked. Components of a design system are not checked either: correct those in the design that they come from.

## Check a design with an agent

Agents use the tool `check` over MCP. The rules and the results are the same as in the panel.

| Argument | Description |
|---|---|
| `design` | The id of the design. |
| `node` | Optional. The id of a frame or a page. Default: the first page. |

```text
2 findings:
- Contrast: "6 seats left": 2.25 to 1, needs 4.5. Use var(--text-soft) instead of #9db0b7: 6.6 to 1. In a1-left, a2-left, on "Trips"
- Does not fit: "Book the selected trip": 21 px outside of Book. In book-text, on "Trips"
```

Findings that people ignored are left out. The tool changes nothing: the agent corrects the layers with `edit_nodes` and calls `check` again.

**Note:** The tool needs Chrome or Chromium on the computer that runs blooddesign, as pictures do. The panel works without it.

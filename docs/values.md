# Values and design systems

A value is a colour, a size, a typeface or a shadow with a name. Layers use the name, so you change it in one place. A design system shares values and components with other designs.

## Add a value

1. Open **Values** in the panel on the right.
2. Click **New** and choose what it is, such as a colour or a size.
3. Enter a name, such as `accent`, and the value.

A value can have a second side for dark mode, under **Dark**. In code, each value is a CSS variable, such as `var(--accent)`.

To use a value, choose it in a field of the panel **Design**, for example as the fill of a layer.

## Show a design in dark mode

Open the menu of the design in the top bar and choose **Show the design in dark**. All values then use their dark side.

## Name the values of a design

A design that you imported often has colours without names. In **Values**, click **Name what repeats**. It lists the colours, typefaces and shadows that occur three
times or more, and the layers with the same structure. Choose what to take and change the names. The design looks as before.

![The sheet with rows, cards and buttons that a design repeats, each with a field for its name](../changelogs/pictures/repeats.png)

## Make a design system

1. Open a design with the values and components that you want to share.
2. In **Values**, under **Design system**, click **Make this design one**.

The design is now the source of the system. You can also begin on the page **Design systems**: from a look, from a description, or [from your code](from-code.md).

When you change the source, click **Publish** in the top bar. Other designs show that there is a new edition, and take it with **Update**.

## Use a design system

In **Values**, under **Design system**, click **Use one** and choose it. Its components are then in the **Library**.

## Keep a design in its system

Under **What agents have to do** in **Values**, choose what happens with colours, typefaces and shadows that are not in the system:

- **Off**: nothing.
- **Tell agents**: an agent hears which of its values are outside of the system.
- **Keep to the system**: a drawing with other values is refused, and the agent learns the closest value of the system.

People are never stopped. The panel lists what is outside. **Use** beside a finding takes the closest value, and **Correct all** replaces all values that are exactly the same.

![The panel Values with the number of values that are not in the system](../changelogs/pictures/system-guard.png)

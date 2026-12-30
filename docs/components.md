# Components

A component is a layer that you use in many places, such as a button or a card. When you change the component, all its copies follow.

## Make a component

1. Select a frame.
2. Right-click it and choose **Make a component**. Or press Ctrl Alt K, or ⌘ ⌥ K on a Mac.

## Use a component

1. Open **Library** in the panel on the right.
2. Under **Components**, click the picture of a component.

This puts a copy on the canvas. You can change its words, pictures, colours and sizes, and it still follows the component in everything else.

![The components of a design system in the Library](../changelogs/pictures/component-pictures.png)

To make a copy into plain layers, right-click it and choose **Make it independent**.

## Add variants

Variants are versions of one component, such as a small and a large button.

1. Select the component.
2. In **Design**, under **Component**, click **Add a variant**.
3. Under **Variant**, name what is different as properties with a value, such as `size=large, tone=quiet`.
4. Change the look of the variant.

Components with the same **Family** belong together. Select a copy to choose which variant it shows.

## Find what repeats

An imported page often has the same card many times. **Name what repeats** in **Values** finds layers with the same structure and makes a component of them. It also
finds [colours, typefaces and shadows](values.md#name-the-values-of-a-design) without a name.

## Share components with other designs

Components of a design belong to that design. To use them in others, make the design the source of a [design system](values.md#make-a-design-system).

## Use your own components in code

A component can [say which code it stands for](code.md), such as `Button` of Ant Design. React code then uses that component.

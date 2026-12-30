# Components that name their code

A component of a design can say which code it stands for: a component of a library, or a file of your repository. React code of a design then uses
that component in place of the layers.

```json
{
  "from": "antd",
  "name": "Button",
  "props": {
    "": { "htmlType": "button" },
    "size=large": { "size": "large" },
    "tone=main": { "type": "primary" }
  },
  "text": "children"
}
```

| Key | What it is |
|---|---|
| `from` | A package such as `antd` or `@radix-ui/themes`, or a file from the root of the repository, such as `src/components/Button.tsx`. |
| `name` | What the package or the file exports under this name. It begins with a large letter. |
| `props` | The properties in code for each variant of the family. An empty name holds for all variants. One such as `size=large, tone=main` holds where both are so, and comes last. |
| `text` | Where the words of a copy go: `children`, or a property such as `title`. These are the first words that show in the component. Without it the words stay out. |

Each component has one link, and the variants of a family share it.

- **By hand**: pick the component and open **Code** in the inspector.
- **By an agent**: `edit_nodes` takes the link as text in `stands_for`. `read_design` and `get_design_system` show it. The task **From code** for a new
  design system asks for the links too.
- **From your project**: [`blooddesign from-code`](from-code.md) sets the link of each component that it reads.

The link goes with the component: into the editions of its design system, `.blooddesign` files and [folders](folder.md).

## What the code looks like

```tsx
import { Button } from "antd";
import "./Pay.css";

export function Pay() {
  return (
    <div className="dy">
      <div className="pay">
        {/* In the design: width: 100% */}
        <Button htmlType="button" size="large" type="primary">Pay 24.00</Button>
      </div>
    </div>
  );
}
```

- What a copy changes and the code cannot say is in a comment above it: its size and place, other colours, more words, where a click leads.
- A file is imported by its path from the root, without its ending. Tell your project about it with `paths` in `tsconfig.json`, or change the line.
- The rules that make elements neutral lie in the CSS layer `neutral`, so that the look of the library stays.
- A component without a link becomes its layers, and so does a component when you ask for the code of the component itself.

## What a link may say

Names and values get into code, and can come from a stranger. For this reason a name is only a name, and a value is only a text.

- `from` has letters, digits and `@ / . - _`, and never leads out of the repository.
- A property has a plain name. Those that take functions, HTML or styles are refused: names that begin with `on`, `dangerouslySetInnerHTML`, `srcDoc`,
  `style`, `ref`, `key` and `children`.
- A value is a text on one line. Only `true` and `false` are written as what they are. Numbers stay texts. Addresses that run code, such as `javascript:`, are refused.

## In a pull request

[`blooddesign compare`](review.md) says when a component changed in the design and its file did not change with it.

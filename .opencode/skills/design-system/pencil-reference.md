# Pencil reference

Mechanics for applying the [design-system](SKILL.md) rules in `docs/design/padel-friend-clubhouse.pen` through the Pencil MCP `execute` tool. The file is encrypted: read it only through Pencil.

## Audit

Lists every literal style value in a frame, grouped, with the node that holds it. Run it on each frame you touched; every row must be an **Allowed literal**.

```js
const props = ["gap","padding","cornerRadius","fontSize","fontWeight","fontFamily","lineHeight","letterSpacing","strokeWidth","fill","stroke"];
const lit = x => x !== undefined && x !== 0 && typeof x !== "object" && typeof x !== "boolean" && !(typeof x === "string" && x.startsWith("$"));
const rows = {};
Get(FRAME_ID, (n, c) => {
  props.forEach(p => {
    const v = n[p]; if (v === undefined || (n.type === "ref" && p === "fill")) return;
    const vals = Array.isArray(v) ? v.map(f => f && f.color !== undefined ? f.color : f)
      : typeof v === "object" ? (v.color !== undefined ? [v.color] : v.type ? [] : Object.values(v)) : [v];
    vals.forEach(x => { if (lit(x)) { const k = `${p}:${x} | ${n.name} < ${c.parentCtx?.node.name}`; rows[k] = (rows[k] || 0) + 1 } });
  });
  (Array.isArray(n.effect) ? n.effect : n.effect ? [n.effect] : []).forEach(e => {
    if (e.type === "shadow" && !String(e.color).startsWith("$")) rows[`shadow:${e.color} | ${n.name}`] = 1;
  });
});
Object.keys(rows).forEach(k => Print(k, "×" + rows[k]));
```

Instance overrides hide in `descendants`; check them with `Get(FRAME_ID, n => n.descendants && /"(gap|padding|cornerRadius|fontSize|fontWeight|fontFamily)":[^"$]/.test(JSON.stringify(n.descendants)) && Print(n.id, n.name))`.

## `execute` gotchas

- A brace-less `for (const x of xs) stmt;` fails at runtime ("x is not defined"). Use `xs.forEach(...)` or braces.
- Clear a theme with `Update(id, {theme: {}})`; `theme: undefined` is ignored.
- Renaming a variable has no API: add the new name, rebind every reference, then `SetVariables(rest, true)` without the old one. References inside an instance (overrides, replaced slots) are reached with `Get(visit, {resolveInstances: true})` and updated by path, `instanceId/childId`.
- Re-sending an instance's `descendants` that contain a replaced slot (`type` present) recreates the nested nodes with new IDs. Prefer `Update("instanceId/childId", …)` for single values.
- `Copy` of a section that contains a component yields an instance of it; delete the leftover after copying a section as a template.
- A colour swatch shows both themes from one variable by giving each half its own `theme` (`{mode: "light"}` / `{mode: "dark"}`) and `fill: "$var"`.
- After `Replace`, warnings like "fill_container but not inside a flexbox layout" can refer to the replaced node's old state. Confirm with `Get` bounds before acting.
- Growing `Reusable Components` or `Foundations` can make them overlap their neighbour on the canvas; check top-level bounds after large additions.

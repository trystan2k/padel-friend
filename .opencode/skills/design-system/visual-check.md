# Visual check

Puts the running screen next to its Pencil frame. Required for every UI change: the implementer runs it before returning, the UX reviewer confirms it on the final diff. It replaces the generic `design-vision-loop` skill, whose targets, widths and theme switch don't fit this project.

## Steps

1. **Lint first.** `pnpm lint` is green. Don't spend screenshots on code with raw values or native controls.
2. **Frame.** `TakeScreenshot([frameId])` for each screen and state in the design map, in light and dark. Dark is set on the wrapper frame (see Themes in [SKILL.md](SKILL.md)); a read-only agent uses the light shot plus `GetVariables()` instead of changing the theme.
3. **App.** Render the same screen and state with the same kind of data, and capture it with Playwright (`playwright-cli` skill):
   - at the frame's own width, to compare with Pencil;
   - at 360×800 and 414×896, for overflow and layout. Pencil has no say there unless a frame of that width exists. Mobile only: desktop isn't supported, so don't capture or review desktop widths.
   - in light and dark. The app reads the theme from the `theme` cookie (`light` | `dark`) and sets `data-theme` on `<html>`; emulating `prefers-color-scheme` changes nothing.
   - States that need a session or data reuse the `e2e/` fixtures on the test stack. That is a DB-touching run: get clearance first (`AGENTS.md`).
4. **Compare**, part by part: element order, component and variant, spacing, type style, colour role, radius, border, shadow, icon, copy. When a part looks close, read the frame's variable and the computed style rather than judging by eye.
5. **Fix and repeat** until the only differences left are the ones `AGENTS.md` allows. Read the browser console too: an error is a defect.

Keep screenshots in `$TMPDIR/<ID>-design/<frameId>-<width>-<theme>.png` and list the paths in the report. Don't commit them.

## Result

One row per screen and state:

| Screen / state | Frame | Widths | Light | Dark | Differences left (reason, approved by) |
| -------------- | ----- | ------ | ----- | ---- | -------------------------------------- |

A cell you couldn't check says `blocked: <reason>`. A blocked cell is never a pass.

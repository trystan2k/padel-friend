# PAF-263 — Align Home and Privacy pages with Pencil

Frames: `xhsTX`, `QtxDQ`, `DHZoj`, `HkMpo`, `QqUGZ`. Finding numbers refer to the Linear issue.

## Units

| Unit | Content | Findings | Evidence |
| ---- | ------- | -------- | -------- |
| 1 | Shared components: `Icon` names, `GlyphTile` (used by `CommunityCard`, `ListRow`), `TextAnchor` | 9-12 (component side) | component unit tests; existing consumer tests unchanged |
| 2 | Home page, header controls, footer | 1-3, 6-10, 13 | `test/public-homepage.ui.test.tsx`, `e2e/home.spec.ts` |
| 3 | Privacy page: structure, rhythm, links, list order, title | 4-8, 10, 12, 14, 15, 18 | `test/privacy.test.tsx` |
| 4 | Pencil: `Glyph tile` component, frame instances, button size, body line height, privacy copy | 3, 11, 16, 17 | Pencil screenshots, literal audit |

Units 1-3 by the implementer; unit 4 by the orchestrator. No DB changes.

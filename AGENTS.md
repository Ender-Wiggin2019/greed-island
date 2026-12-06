# Greed Island · Masadora Magic Shop — Project Guidelines

Before making any UI, visual, icon, or gameplay changes in this repository, read and follow [`docs/ui-design-guidelines.md`](./docs/ui-design-guidelines.md).

## Non-Negotiable UI Rules
1. **ZERO Unicode Emojis in UI**: Never use Unicode emojis (`🎲`, `✨`, `🔥`, `🛡️`, `💳`, `🎉`, etc.) as icons or decorations in components, styles, or user-facing UI text.
2. **Custom-Drawn Icons Only**: All UI icons must be bespoke Greed Island vector SVGs authored in `src/components/IslandGlyphs.jsx` or official project illustrations in `public/art/icons/*.webp`.
3. **Theme Fidelity**: Match the Masadora Magic Shop aesthetic (`references/shop-desktop.webp`): deep emerald velvet, antique hammered brass, dark walnut wood trim, serif display typography, and authentic Hunter × Hunter / Greed Island terminology.
4. **Automated Guard**: Run `npm test` after every change; `src/utils/ui-guidelines.test.mjs` enforces the zero-emoji rule across `src/components/` and `src/main.jsx`.

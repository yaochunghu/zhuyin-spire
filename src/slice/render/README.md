# Slice SVG renderer

Standalone DOM SVG adapter for the line-art demo; it is not wired into the game. `createRig(recipe, { theme, pencil, seed })` returns a rig with `svg`, `setTheme`, `setPencil`, `setJoint`, `tick(seconds)`, `toJSON`, and `destroy`. The caller owns the animation clock. `loadRecipe` validates and copies recipe data.

Recipes are JSON trees: nodes name a registered part and contain a pivot (`at`), joint `angle`, `scale`, `z`, `params`, and `children`; `idle` describes sinusoidal joint motion. Text parts are SVG text and never receive pencil paths.

Colors use the VS-A01 role table in `roles.json` and its `--r-*` CSS variables. Recipes name roles rather than literal colors; theme changes only variables. Pencil `on` redraws seeded strokes every 0.4 seconds, `off` draws clean strokes, and `reduced-motion` freezes the pencil and pose.

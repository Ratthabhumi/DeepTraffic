# DeepTraffic

- Before changing anything in `web/`, read [`.interface-design/system.md`](.interface-design/system.md). It decides over any installed UI skill.
- Checks for `web/`: `npm run lint`, `npm run types`, `npm test`, `npm run e2e`. Checks for Python: `python -m pytest`.
- Do not edit `web/data/` by hand. The export scripts write it from committed results.
- `web/data/scene.json` comes from `python -m scripts.scene.export_web`. Run `npm run assets` before the web checks.
- Keep the image classifier separate from both forecasts, and never present it as tested on Thai roads.
- Never show I-94 results as Bangkok or KMITL, or mix its volumes with KMITL-area speeds.

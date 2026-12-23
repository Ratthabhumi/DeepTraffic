# DeepTraffic

- Before changing anything in `web/`, read [`.interface-design/system.md`](.interface-design/system.md). It decides over any installed UI skill.
- Checks for `web/`: `npm run lint`, `npm run types`, `npm test`, `npm run e2e`. Checks for Python: `python -m pytest`.
- Do not edit `web/data/` by hand. `scripts/export_site.py` and `scripts/export_local.py` write it from committed results.
- Never show I-94 results as Bangkok or KMITL, or mix its volumes with KMITL-area speeds.

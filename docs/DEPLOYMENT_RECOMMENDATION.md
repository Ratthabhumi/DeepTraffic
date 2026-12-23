# Deployment recommendation

> **Update, 23 December 2026.** Publish the browser app instead. It needs no server; the steps are in [`WEB_APP.md`](WEB_APP.md#publish). The text below covers only the Streamlit app.

**Recommendation: Streamlit Community Cloud.** Nothing is published. The owner decides, because publishing needs the owner's account and makes the page public.

## Options

Limits and prices were read on 22 December 2026 and can change.

| | Streamlit Community Cloud | Render | Hugging Face Spaces (Docker) |
|---|---|---|---|
| Cost | No price listed for public apps | Free with 512 MB; $7 a month still has 512 MB | Docs say Docker needs a paid plan; reported as $9 a month |
| Memory | [690 MB to 2.7 GB](https://docs.streamlit.io/deploy/streamlit-community-cloud/manage-your-app) (figures dated February 2024) | [512 MB](https://render.com/pricing) | [16 GB](https://huggingface.co/docs/hub/en/spaces-overview) |
| Fits this app (about 370 MB in use and 1,130 MB while training, measured on Windows) | Yes, but close to the lower limit | No | Yes |
| Sleeps when idle | After 12 hours | After 15 minutes | Yes |
| Setup | Connect the repository, no container | Container or build command | A container to write and maintain |
| Upkeep | Redeploys on every push | Redeploys on every push | A second repository |

**Trade-off.** Community Cloud is the least work and free. In return, it has no build step, little guaranteed memory and no uptime promise, and it is hosted in the United States. That is fine for a public demo of US data. It is **not** a home for KMITL data, which would need a host OPRE accepts.

## What was prepared

- **The app sets itself up.** Community Cloud has no build command, so on first start the app downloads the dataset, checks its SHA-256 and trains the models. Visitors see a waiting message. This repeats when the host clears its files.
- **Smaller install.** `requirements.txt` points Linux to the CPU build of PyTorch. A dependency check for Linux with `uv`, the host's installer, found every pinned version without the PyTorch GPU packages. It resolved versions only; nothing was installed on Linux.
- **No fixed listening address.** `.streamlit/config.toml` no longer pins the app to `localhost`, which could stop a host from reaching it.

## Steps for the owner

1. Merge PR 1, or choose the `phase2-4-mvp` branch in step 3.
2. Sign in at https://share.streamlit.io with the GitHub account that owns the repository.
3. Choose **Create app**, then the repository, the branch and `app.py`.
4. Under **Advanced settings**, choose **Python 3.12**. Leave the secrets empty.
5. Deploy, open the page and wait for the first setup to finish.
6. In the build log, check that Python is 3.12 and that `torch` ends in `+cpu`.

If the app runs out of memory, stop there. The fallback is a paid host with at least 2 GB, using:

```bash
pip install -r requirements.txt && python -m scripts.setup_app
streamlit run app.py --server.address 0.0.0.0 --server.port 8501   # health check: /_stcore/health
```

## The deployment is complete only when

- [ ] The public address opens in a private browser window without signing in.
- [ ] 15/05/2018 at 17:00 shows about 6,501 vehicles, with a range of about 6,137 to 6,864. Models trained on Linux may differ slightly.
- [ ] 05/12/2017 at 18:00 shows a missing-data message and no number.
- [ ] The starting CO₂e scenario shows a base value of about 393 kg.
- [ ] The notice that this is US data, not KMITL, is visible in Thai and English.
- [ ] The page works on a real phone.

**To take it down,** delete the app in the Community Cloud dashboard. To undo a bad change, revert the commit; the host redeploys.

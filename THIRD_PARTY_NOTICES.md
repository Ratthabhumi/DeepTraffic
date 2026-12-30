# Third-party notices

Reviewed on 24 December 2026. These are engineering notes, not legal advice. The project's own code and documents are all rights reserved ([`LICENSE`](LICENSE)); nothing here changes that.

**Summary**

| Use | Status |
|---|---|
| Course work, portfolio and the free public demo | No conflict found. Attribution is given on the site and here |
| Selling the project, or using the image models commercially | **Not cleared.** See [open questions](#open-questions-before-commercial-use) |

## Data and pictures

| Material | Owner | Terms | Where it is used |
|---|---|---|---|
| [Traffic Density Singapore](https://www.kaggle.com/datasets/rahat52/traffic-density-singapore) | rahat52, Kaggle | GNU Free Documentation License 1.3, as stated on the Kaggle page | Trained and tested the image models. No picture is in this repository or on the site; `results/scene/manifest.csv` lists file names, hashes and labels |
| [Traffic Images](https://data.gov.sg/datasets/d_6cdb6b405b25aaaacbaf7689bcc6fae0/view) | Land Transport Authority, Singapore | [Open Data Licence 1.0](https://data.gov.sg/open-data-licence): commercial and non-commercial use, with attribution | Three reduced example pictures in `web/samples/` |
| [Metro Interstate Traffic Volume](https://doi.org/10.24432/C5X60B) | J. Hogue, UCI | CC BY 4.0 | I-94 forecasts |
| [Probe data](https://itic.longdo.com/opendata/probe-data/) | iTIC Foundation | CC BY 4.0 | KMITL-area speeds, as hourly averages |
| Road data | © OpenStreetMap contributors | ODbL | Choosing the roads for KMITL-area speeds |

## Starting weights of the image models

ResNet50 (`IMAGENET1K_V2`) and EfficientNet-B0 (`IMAGENET1K_V1`) come from torchvision.

- The torchvision code is BSD 3-Clause.
- torchvision does not grant a clear licence for the weights. Its [README](https://github.com/pytorch/vision#pre-trained-model-license) says that pre-trained models may carry terms from the data they were trained on, and that users must check whether their use is allowed.
- The ImageNet access terms allow the pictures for non-commercial research and education only. No ImageNet picture is used or stored here.

## Software sent to visitors of the site

| Software | Licence | Text |
|---|---|---|
| ONNX Runtime Web 1.31.1, © Microsoft Corporation | MIT | [`web/licenses/onnxruntime-LICENSE.txt`](web/licenses/onnxruntime-LICENSE.txt), and [notices of its own components](https://github.com/microsoft/onnxruntime/blob/v1.31.1/ThirdPartyNotices.txt) |
| D-FINE small, trained on COCO, by the [D-FINE authors](https://github.com/Peterande/D-FINE), [ONNX conversion](https://huggingface.co/onnx-community/dfine_s_coco-ONNX) unchanged | Apache 2.0 | [Licence](https://www.apache.org/licenses/LICENSE-2.0) |
| Archivo and Anuphan fonts | SIL Open Font License 1.1 | `web/fonts/*-LICENSE.txt` |

## Software used for training and checks only

Not included in this repository or on the site. Licences were read from the installed packages.

| Licence | Packages |
|---|---|
| BSD 3-Clause and similar | NumPy, pandas, scikit-learn, PyTorch, torchvision, Altair |
| Apache 2.0 | XGBoost, Streamlit, ONNX, OpenCV, Playwright, TypeScript |
| MIT and similar | ONNX Runtime, ONNX Script, pytest, Pillow, ESLint, globals |
| Matplotlib licence (based on the Python licence) | Matplotlib |
| MPL 2.0 | axe-core for Playwright |

## Open questions before commercial use

1. **Dataset (GFDL 1.3).** Commercial use is allowed, but modified versions must stay under the GFDL. Whether trained weights count as a modified version is not settled.
2. **ImageNet weights.** Whether the non-commercial terms of the pictures reach weights trained on them is not settled either.
3. **Way out.** Train again from starting weights with clear commercial terms, on pictures taken directly from data.gov.sg with the project's own labels. Otherwise ask a lawyer before a sale.

The forecasts do not use the image models, so questions 1 and 2 do not affect them.

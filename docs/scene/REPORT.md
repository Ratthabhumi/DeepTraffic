# Traffic scene classification: experiment report

Two CNNs pretrained on ImageNet were fine-tuned to sort one traffic camera picture into **free flow**, **moderate** or **heavy**. Every number comes from [`results/scene/`](../../results/scene). The data is described in [`DATASET.md`](DATASET.md).

## Result in short

| Test | Measure | ResNet50 | EfficientNet-B0 | Always "free flow" |
|---|---|---|---|---|
| Cameras seen in training, 503 pictures | Accuracy | 86.9% | **89.9%** | 63.0% |
| | Macro F1 | 0.834 | **0.881** | 0.258 |
| New cameras, 752 pictures | Accuracy | 84.6% | 83.4% | 63.3% |
| | Macro F1 | 0.749 | 0.745 | 0.258 |

- **On familiar cameras EfficientNet-B0 is better.** The macro F1 gap is 0.046 (95% interval 0.014 to 0.082).
- **On new cameras there is no measurable winner.** ResNet50 is 0.004 ahead (95% interval −0.146 to +0.046).
- **EfficientNet-B0 is the recommended network.** It is as good or better, 5.9 times smaller and about 3 times faster.
- **Moderate is the hard class** for both, and it is also the least clearly defined label.

## Method

| Step | Choice | Reason |
|---|---|---|
| Classes | Five published levels merged into three | See [`DATASET.md`](DATASET.md) |
| Split | By scene and by camera | Random splitting would leak almost identical frames |
| Input | Whole frame squeezed to 224 × 224, ImageNet mean and deviation | A crop could remove a lane |
| Augmentation, training only | Mirror, up to 5° rotation, small shift and zoom, light and colour changes, some grey pictures, small erased patches | More variety without changing how dense the traffic is |
| Networks | ResNet50 (`IMAGENET1K_V2`), EfficientNet-B0 (`IMAGENET1K_V1`), each with a new three-class layer | An established deep residual network against a small efficient one |
| Stage 1 | 3 epochs, new layer only, learning rate 0.001 | A random layer would damage the pretrained features |
| Stage 2 | Up to 15 epochs, later blocks too, learning rate 0.0001 for them and 0.0003 for the new layer, cosine schedule | Adapts high-level features, keeps general early ones |
| Loss | Cross entropy with class weights | Free flow is 63% of the pictures |
| Optimiser | AdamW, weight decay 0.0001, batch 32, seed 42 | Same for both |
| Selection | Best validation macro F1, stop after 4 epochs without gain | Macro F1 counts the rare classes equally |
| Confidence | One temperature per network, fitted on validation | Never changes the answer, only the percentage |

Settings are in [`configs/scene.json`](../../configs/scene.json). They were fixed before training and there was no search, so neither network got extra tuning. The code and training records were committed before the test pictures were scored, and the test was scored once.

**How learning works here.** A picture passes forward through the layers to three scores. Softmax turns them into probabilities, and cross entropy measures how wrong they are. Back-propagation gives the gradient of that loss for each unfrozen weight, and AdamW takes a small step against it. The convolution layers already know edges, textures and shapes from ImageNet; fine-tuning teaches the later ones what dense traffic looks like.

## Training

| | ResNet50 | EfficientNet-B0 |
|---|---|---|
| Parameters | 23.5 million | 4.0 million |
| Trained in stage 2 | 22.1 million | 3.9 million |
| Epochs run, epoch kept | 10, 6 | 16, 12 |
| Best validation macro F1 | 0.894 | 0.889 |
| Training time, 6-core Intel i5-9500, no GPU | 68 min | 69 min |
| One picture on the same CPU, PyTorch | 83 ms | 28 ms |
| Checkpoint, 32-bit | 94.4 MB | 16.3 MB |
| Browser file, 16-bit | 47.2 MB | 8.6 MB |

The computer was also used for other work during training, so the times are rough.

![Learning curves](figures/learning_curves.png)

Fine-tuning the later blocks helped far more than training the last layer alone: at the end of stage 1, validation macro F1 was 0.741 for ResNet50 and 0.793 for EfficientNet-B0.

**Overfitting is visible.** EfficientNet-B0's training loss keeps falling to about 0.05, while its validation loss is lowest at epoch 4 and then rises. Its validation macro F1 still improved a little until epoch 12. The network became overconfident more than it became wrong, which is why its temperature is 1.71. Early stopping limited this.

## Test results

![Test scores](figures/test_scores.png)

| Network, test | Accuracy (95% interval) | Precision | Recall | Macro F1 (95% interval) | F1 free flow | F1 moderate | F1 heavy |
|---|---|---|---|---|---|---|---|
| ResNet50, familiar | 0.869 (0.827 to 0.902) | 0.845 | 0.831 | 0.834 (0.793 to 0.871) | 0.914 | 0.649 | 0.940 |
| EfficientNet-B0, familiar | 0.899 (0.865 to 0.928) | 0.879 | 0.883 | 0.881 (0.845 to 0.911) | 0.931 | 0.754 | 0.958 |
| ResNet50, new cameras | 0.846 (0.729 to 0.980) | 0.763 | 0.738 | 0.749 (0.332 to 0.785) | 0.954 | 0.585 | 0.707 |
| EfficientNet-B0, new cameras | 0.834 (0.740 to 0.962) | 0.761 | 0.741 | 0.745 (0.352 to 0.768) | 0.947 | 0.629 | 0.658 |

Precision and recall are averages over the three classes. The intervals resample whole scenes or whole cameras, because frames of one place are not independent.

![Confusion matrices](figures/confusion_matrices.png)

## Discussion

**Mistakes are between neighbours.** Free flow and heavy were never confused on familiar cameras, and once per network on new cameras. When ResNet50 misses a moderate picture on familiar cameras, it usually says free flow (36 of 44 misses).

**Generalisation.** Macro F1 drops by 0.086 for ResNet50 and 0.136 for EfficientNet-B0 on new cameras. The advantage of EfficientNet-B0 disappears there, which suggests that part of it was knowledge of the cameras.

**The new-camera test is weaker than its size suggests.** 116 of its 126 heavy pictures come from one camera, and 14 of its 17 cameras have almost only free flow. When resampling leaves that camera out, the heavy class nearly vanishes and macro F1 collapses. That causes the very low interval ends. The test shows that both networks work on unseen roads, but it cannot rank them.

**Imbalance.** Always answering free flow is right 63% of the time, so accuracy alone flatters any model. Class weights and macro F1 address this. Heavy, the rarest class, is found in 98% of cases on familiar cameras.

**Confidence.** On familiar cameras the shown confidence is off by 1.3 points on average for EfficientNet-B0 and 3.1 for ResNet50; on new cameras by 3.0 and 4.7. The adjustment helped EfficientNet-B0 on both tests but made ResNet50 slightly worse (3.1 against 2.7, and 4.7 against 3.3).

**Outside Singapore**, not part of the comparison:

| Check | ResNet50 | EfficientNet-B0 |
|---|---|---|
| One Seattle highway camera, 254 labelled clips: accuracy | 84.3% | 61.8% |
| Same clips: macro F1 | 0.700 | 0.504 |
| 99 news-style photos of jams removed from the dataset: called heavy | 98 | 95 |

The Seattle labels describe speed, not density, and come from one camera, so this is a warning about moving to other places, not a ranking. Both networks call most of Seattle's medium traffic heavy.

## Limits

- One training run and one seed per network. Another seed could change small gaps.
- One person's labels, with no counting rule. Part of the error is label noise and cannot be removed.
- Singapore expressways only. **Nothing here is evidence about Thai roads.** Local use needs labelled local pictures.
- The network always answers, even for a picture without a road.
- A still picture shows density. It cannot show speed, a cause or a trend.
- The classifier is separate from the forecasts in DeepTraffic. Its answers are not an input to them.

## In the browser

The site runs both networks with ONNX Runtime Web in the visitor's browser, so pictures are not uploaded and no server holds PyTorch. Weights are stored as 16-bit numbers to halve the download.

All 1,255 test pictures were scored again with the browser files in ONNX Runtime. 1,254 answers match for each network. In the one that differs, the two best classes were within 0.004 of each other. The largest change in any probability is 0.007. The first export rule demanded a perfect match; it now allows a change only for such near ties and records the count.

## Reproduce

```bash
uv pip install -r requirements-scene.txt --index-strategy unsafe-best-match
python -m scripts.scene.prepare                  # download, audit, split
python -m scripts.scene.train efficientnet_b0
python -m scripts.scene.train resnet50
python -m scripts.scene.evaluate --verify        # needs the two checkpoints
python -m scripts.scene.export_web
python -m scripts.scene.figures
```

`evaluate` without `--verify` refuses to run while results exist. Training again on another computer gives similar, not identical, numbers. The checkpoints are not in Git; `results/scene/train_*.json` holds their SHA-256. They are in `checkpoints/scene/` on the owner's computer and need a backup.

## Next

Frames taken from a video could go through the same classifier one at a time. Counting vehicles would need an object detector and new labels. Neither is built. The most useful next step is about 300 labelled pictures of Thai roads as a local test.

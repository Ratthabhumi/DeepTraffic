"""Baselines and a fully connected network behind one fit/predict interface.

fit(x, y) trains for a fixed length. fit(x, y, x_val, y_val) stops early on
validation MAE and stores the best length in `best_steps`.
"""

import numpy as np
import torch
from torch import nn
from xgboost import XGBRegressor


class HistoricalAverage:
    """Mean training volume for the target's weekday and hour."""

    def fit(self, x, y):
        self.table = y.groupby([x["weekday"], x["hour"]]).mean()
        self.fallback = y.mean()
        return self

    def predict(self, x):
        keys = list(zip(x["weekday"], x["hour"]))
        return self.table.reindex(keys).fillna(self.fallback).to_numpy()


class LastWeek:
    """Persistence: the volume observed 168 hours earlier."""

    def fit(self, x, y):
        return self

    def predict(self, x):
        return x["lag_168"].to_numpy()


class XGBoost:
    def __init__(self, max_depth, learning_rate, objective, steps=2000, patience=50, seed=0):
        self.params = dict(
            max_depth=max_depth, learning_rate=learning_rate, objective=objective,
            subsample=0.8, colsample_bytree=0.8, tree_method="hist",
            eval_metric="mae", random_state=seed, n_jobs=1,
        )
        self.steps, self.patience = steps, patience

    def fit(self, x, y, x_val=None, y_val=None):
        early = x_val is not None
        self.model = XGBRegressor(
            n_estimators=self.steps, early_stopping_rounds=self.patience if early else None,
            **self.params,
        )
        self.model.fit(x, y, eval_set=[(x_val, y_val)] if early else None, verbose=False)
        self.best_steps = self.model.best_iteration + 1 if early else self.steps
        return self

    def predict(self, x):
        return np.clip(self.model.predict(x), 0, None).astype(float)


class FCNN(nn.Module):
    """Input (batch, n_features) -> ReLU hidden layers -> output (batch,).

    The output is one unbounded, standardised volume. No activation follows
    the last layer because this is regression.
    """

    def __init__(self, n_features, hidden):
        super().__init__()
        layers, width = [], n_features
        for size in hidden:
            layers += [nn.Linear(width, size), nn.ReLU()]
            width = size
        self.layers = nn.Sequential(*layers, nn.Linear(width, 1))

    def forward(self, x):
        return self.layers(x).squeeze(-1)


class FCNNRegressor:
    """Scaling, training loop and early stopping around FCNN."""

    def __init__(self, hidden, learning_rate, loss, steps=200, patience=15, batch_size=256, seed=0):
        self.hidden, self.learning_rate, self.loss = tuple(hidden), learning_rate, loss
        self.steps, self.patience, self.batch_size, self.seed = steps, patience, batch_size, seed

    def _tensor(self, x):
        return torch.tensor(((x - self.x_mean) / self.x_std).to_numpy(), dtype=torch.float32)

    def fit(self, x, y, x_val=None, y_val=None):
        torch.set_num_threads(1)
        torch.use_deterministic_algorithms(True)
        torch.manual_seed(self.seed)
        # Scaling statistics come from the training samples only.
        self.x_mean, self.x_std = x.mean(), x.std(ddof=0).replace(0, 1.0)
        self.y_mean, self.y_std = float(y.mean()), float(y.std(ddof=0))
        inputs = self._tensor(x)
        targets = torch.tensor(((y - self.y_mean) / self.y_std).to_numpy(), dtype=torch.float32)

        self.net = FCNN(x.shape[1], self.hidden)
        loss_fn = {"mse": nn.MSELoss(), "mae": nn.L1Loss()}[self.loss]
        optimiser = torch.optim.Adam(self.net.parameters(), lr=self.learning_rate)
        self.history, best, best_state = [], np.inf, None
        for epoch in range(1, self.steps + 1):
            self.net.train()
            total = 0.0
            for batch in torch.randperm(len(inputs)).split(self.batch_size):
                optimiser.zero_grad()
                loss = loss_fn(self.net(inputs[batch]), targets[batch])  # forward pass
                loss.backward()                                          # back-propagation
                optimiser.step()                                         # gradient update
                total += loss.item() * len(batch)
            row = {"epoch": epoch, "train_loss": total / len(inputs)}
            if x_val is not None:
                row["val_mae"] = float(np.abs(self.predict(x_val) - y_val.to_numpy()).mean())
                if row["val_mae"] < best:
                    best, self.best_steps = row["val_mae"], epoch
                    best_state = {k: v.clone() for k, v in self.net.state_dict().items()}
            self.history.append(row)
            if x_val is not None and epoch - self.best_steps >= self.patience:
                break
        if best_state is None:
            self.best_steps = self.steps
        else:
            self.net.load_state_dict(best_state)
        return self

    def predict(self, x):
        self.net.eval()
        with torch.no_grad():
            scaled = self.net(self._tensor(x)).numpy().astype(float)
        return np.clip(scaled * self.y_std + self.y_mean, 0, None)


CLASSES = {
    "historical_average": HistoricalAverage, "last_week": LastWeek,
    "xgboost": XGBoost, "fcnn": FCNNRegressor,
}


def make(name, **params):
    return CLASSES[name](**params)

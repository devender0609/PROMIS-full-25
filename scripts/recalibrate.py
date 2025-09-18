#!/usr/bin/env python3

import json, argparse, datetime
import numpy as np, pandas as pd
from pathlib import Path
from sklearn.isotonic import IsotonicRegression

def fit_iso_piecewise(x, y, n_grid=121):
    mask = np.isfinite(x) & np.isfinite(y)
    x, y = x[mask], y[mask]
    order = np.argsort(x)
    x_s, y_s = x[order], y[order]
    iso = IsotonicRegression(y_min=20, y_max=80, increasing=True, out_of_bounds="clip")
    _ = iso.fit_transform(x_s, y_s)
    grid = np.linspace(20,80, n_grid)
    mapped = iso.predict(grid)
    return {"type":"piecewise","x":grid.tolist(),"y":mapped.tolist(),"clip_min":20,"clip_max":80}

def fit_sr_two_pass(x, y, n_grid=121, smooth_k=5):
    mask = np.isfinite(x) & np.isfinite(y)
    x, y = x[mask], y[mask]
    mx, sx = x.mean(), x.std(ddof=0) or 1.0
    my, sy = y.mean(), y.std(ddof=0) or 1.0
    x_aff = (x - mx) * (sy / sx) + my
    order = np.argsort(x_aff)
    xa, ya = x_aff[order], y[order]
    iso = IsotonicRegression(y_min=20, y_max=80, increasing=True, out_of_bounds="clip")
    _ = iso.fit_transform(xa, ya)
    grid = np.linspace(20,80, n_grid)
    mapped = iso.predict((grid - mx) * (sy / sx) + my)
    k = smooth_k; pad = k//2
    arr = np.concatenate([np.repeat(mapped[0], pad), mapped, np.repeat(mapped[-1], pad)])
    mapped = np.convolve(arr, np.ones(k)/k, mode='valid')
    mapped = np.maximum.accumulate(mapped)
    mapped = np.clip(mapped, 20, 80)
    return {"type":"piecewise","x":grid.tolist(),"y":mapped.tolist(),"clip_min":20,"clip_max":80}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", required=True)
    ap.add_argument("--out", default="models/crosswalk.json")
    args = ap.parse_args()

    domains = {
        "SR": ("SR_T-Score", "OurSR_T-Score"),
        "PI": ("PI_T-Score", "OurPI_T-Score"),
        "PF": ("PF_T-Score", "OurPF_T-Score"),
        "A":  ("A_T-Score", "OurA_T-Score"),
        "D":  ("D_T-Score", "OurD_T-Score"),
        "F":  ("F_T-Score", "OurF_T-Score"),
    }

    df = pd.read_csv(args.csv)
    models = {}
    for dom, (short_col, our_col) in domains.items():
        x = df[our_col].values.astype(float)
        y = df[short_col].values.astype(float)
        if dom == "SR":
            models[dom] = fit_sr_two_pass(x, y, n_grid=121, smooth_k=5)
        else:
            models[dom] = fit_iso_piecewise(x, y, n_grid=121)

    cw = {"version": "recal_"+datetime.datetime.utcnow().isoformat()+"Z", "trained_at": datetime.datetime.utcnow().isoformat()+"Z", "models": models}
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    with open(args.out, "w") as f:
        json.dump(cw, f, indent=2)
    print("Wrote:", args.out)

if __name__ == "__main__":
    main()

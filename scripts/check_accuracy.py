#!/usr/bin/env python3
"""check_accuracy.py — Evaluate mapping accuracy vs PROMIS short form
See README for usage. This script computes MAE/RMSE/R^2/bias and %≤3T, per domain and overall."""
import argparse, json
from pathlib import Path
import numpy as np, pandas as pd

DOMAINS = {"PF": ("PF_T-Score","OurPF_T-Score"), "PI":("PI_T-Score","OurPI_T-Score"),
           "F":("F_T-Score","OurF_T-Score"), "A":("A_T-Score","OurA_T-Score"),
           "D":("D_T-Score","OurD_T-Score"), "SR":("SR_T-Score","OurSR_T-Score")}

def apply_piecewise(model, x):
    import numpy as np
    xs = np.array(model["x"], float); ys = np.array(model["y"], float)
    x = np.clip(x, xs.min(), xs.max())
    idx = np.searchsorted(xs, x, side="right") - 1
    idx = np.clip(idx, 0, len(xs)-2)
    x1,x2 = xs[idx], xs[idx+1]; y1,y2 = ys[idx], ys[idx+1]
    y = y1 + (y2-y1)*((x-x1)/(x2-x1))
    y = np.clip(y, model.get("clip_min",20), model.get("clip_max",80))
    return y

def metrics(y_true, y_pred):
    import numpy as np
    y_true = np.asarray(y_true, float); y_pred = np.asarray(y_pred, float)
    mask = np.isfinite(y_true) & np.isfinite(y_pred); y_true, y_pred = y_true[mask], y_pred[mask]
    diff = y_pred - y_true
    mae = float(np.mean(np.abs(diff)))
    rmse = float(np.sqrt(np.mean(diff**2)))
    ss_res = float(np.sum((y_true - y_pred)**2)); ss_tot = float(np.sum((y_true - np.mean(y_true))**2))
    r2 = float(1 - ss_res/ss_tot) if ss_tot>0 else float("nan")
    bias = float(np.mean(diff)); pct_within3 = float(np.mean(np.abs(diff)<=3)*100.0)
    return dict(n=int(len(y_true)), MAE=mae, RMSE=rmse, R2=r2, bias=bias, pct_within3=pct_within3)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", required=True)
    ap.add_argument("--crosswalk", default="models/crosswalk.json")
    args = ap.parse_args()
    df = pd.read_csv(args.csv)
    models = json.loads(Path(args.crosswalk).read_text())["models"]
    rows=[]; 
    for dom,(true_col,our_col) in DOMAINS.items():
        if dom not in models: continue
        y_true = df[true_col].values.astype(float); x = df[our_col].values.astype(float)
        y_pred = apply_piecewise(models[dom], x)
        rows.append((dom, metrics(y_true, y_pred)))
    print("Domain  N    MAE   RMSE    R^2   Bias   %≤3T")
    for dom,m in rows:
        print(f"{dom:>3}  {m['n']:>4}  {m['MAE']:5.2f}  {m['RMSE']:5.2f}  {m['R2']:6.3f}  {m['bias']:6.2f}  {m['pct_within3']:6.1f}")
if __name__=='__main__': main()

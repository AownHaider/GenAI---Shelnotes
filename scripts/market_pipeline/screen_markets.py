"""Screen candidate countries for a ShelfNotes market pack.

For each country in the WVS-7 cross-national file, checks:
  - sample size and fieldwork year
  - coverage of every item the indices, grounding and screener need
  - demographics needed for weighting and filters (age, sex, urban, education, region)
  - index reliability (Cronbach's alpha)
  - segmentation quality with the same PCA + GMM procedure as the build (k, bootstrap ARI, silhouette)

Only aggregates are printed/written; no microdata.

  python3 scripts/market_pipeline/screen_markets.py IND BGD IDN EGY TUR GBR NGA BRA DEU MYS
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from build_market_pack import (GMM_FEATURES, INDICES, ITEMS, SEED, clean, cronbach_alpha, fit_gmm, item01,  # noqa: E402
                               weighted_pca, wmean, wstd)

WVS = os.environ.get("WVS7", "/home/user/wvs_data/wvs7.csv")
SCREENER = ["Q46", "Q47", "Q49", "Q48", "Q50", "Q286", "Q287", "Q288", "Q142", "Q143", "Q57", "Q66", "Q67", "Q77",
            "Q6", "Q164", "Q171", "Q158", "Q159", "Q163", "Q206", "Q207", "Q2", "Q3"]
DEMO = ["Q262", "Q260", "H_URBRURAL", "Q275R", "N_REGION_ISO", "W_WEIGHT", "Q288"]


def screen(raw, code):
    out = dict(code=code, n=len(raw), year=int(pd.to_numeric(raw["A_YEAR"], errors="coerce").mode()[0]))
    cover = {c: float(clean(raw[c]).notna().mean()) if c in raw else 0.0 for c in list(ITEMS) + ["Y002"]}
    out["items_missing"] = [c for c, v in cover.items() if v < 0.5]
    out["screener_missing"] = [c for c in SCREENER if cover.get(c, 0) < 0.5]
    out["demo_cover"] = {c: round(float(clean(raw[c]).notna().mean()), 2) if c in raw else 0.0 for c in DEMO}
    out["regions"] = int(clean(raw["N_REGION_ISO"]).nunique())
    items01 = pd.DataFrame({c: item01(raw, c) for c in list(ITEMS) + ["Y002"] if c in raw})
    df = pd.DataFrame(index=raw.index)
    alphas = {}
    for name, spec in INDICES.items():
        cols = [c for c in spec["items"] if c in items01 and cover.get(c, 0) >= 0.5]
        if not cols:
            df[name] = np.nan
            continue
        m = items01[cols].copy()
        for c in spec.get("flip", []):
            if c in m:
                m[c] = 1 - m[c]
        df[name] = m.mean(axis=1, skipna=True)
        a = cronbach_alpha(m) if len(cols) > 1 else None
        alphas[name] = None if a is None else round(a, 2)
    out["alphas"] = alphas
    ok = (df[GMM_FEATURES].isna().sum(axis=1) <= 3) & clean(raw["Q262"]).notna() & clean(raw["Q260"]).notna()
    df = df[ok]
    w = clean(raw.loc[df.index, "W_WEIGHT"]).fillna(1).values if "W_WEIGHT" in raw else np.ones(len(df))
    out["used_n"] = int(len(df))
    cols = [f for f in GMM_FEATURES if df[f].notna().mean() > 0.5]
    out["features_used"] = len(cols)
    X = []
    for f in cols:
        x = df[f].values.astype(float)
        mask = ~np.isnan(x)
        mu = wmean(x[mask], w[mask])
        x = np.where(mask, x, mu)
        X.append((x - mu) / (wstd(x, w) or 1))
    X = np.column_stack(X)
    mu, comps, eig, explained = weighted_pca(X, w)
    Z = (X - mu) @ comps
    best, trials = fit_gmm(Z, w, rng=np.random.default_rng(SEED))
    out["k"] = best["k"]
    out["ari"] = round(best["stability_ari"], 3)
    out["sil"] = round(best["sil"], 3)
    out["min_share"] = round(best["min_share"], 3)
    out["trials"] = [(t["k"], round(t["stability_ari"], 2), round(t["min_share"], 2)) for t in trials]
    return out


def main():
    codes = sys.argv[1:] or ["IND", "BGD", "IDN", "EGY", "TUR", "GBR", "NGA", "BRA", "DEU", "MYS"]
    usecols = set(["A_YEAR", "B_COUNTRY_ALPHA", "Y002"] + list(ITEMS) + DEMO)
    head = pd.read_csv(WVS, nrows=0).columns
    raw_all = pd.read_csv(WVS, usecols=[c for c in head if c in usecols], low_memory=False)
    rows = []
    for code in codes:
        raw = raw_all[raw_all["B_COUNTRY_ALPHA"] == code].reset_index(drop=True)
        if raw.empty:
            print(code, "not in file")
            continue
        r = screen(raw, code)
        rows.append(r)
        print(json.dumps({k: v for k, v in r.items() if k != "trials"}), flush=True)
        print("   trials (k, ari, min_share):", r["trials"], flush=True)
    os.makedirs("scripts/market_pipeline/screen", exist_ok=True)
    json.dump(rows, open("scripts/market_pipeline/screen/screen_results.json", "w"), indent=1)


if __name__ == "__main__":
    main()

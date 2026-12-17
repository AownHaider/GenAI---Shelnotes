"""
ShelfNotes market pack builder.

Turns World Values Survey Wave 7 microdata (never committed: licence forbids
redistribution) into a *derived, synthetic* market pack:

  1. Proxy indices (0-1) built from WVS items, with Cronbach's alpha.
  2. Raking (iterative proportional fitting) of respondent weights to census
     marginals (Pakistan Census 2023; US 2020 Census regions on top of the
     WVS-supplied US calibration weight).
  3. Weighted PCA on standardised indices, then Gaussian Mixture segmentation
     chosen by BIC with a minimum-segment-size rule; silhouette and bootstrap
     stability (adjusted Rand index) reported.
  4. Segment profiles (index z-scores, demographics, weighted size).
  5. A synthetic agent population: each agent takes its demographics from a
     real weighted cell, but every item answer is drawn from a random one of
     its k nearest neighbours in the same segment and demographic cell, so no
     respondent record is reproduced.
  6. Classifier parameters so a human who answers the same screener items can
     be placed into a segment (posterior probabilities).

Usage:
  python3 scripts/market_pipeline/build_market_pack.py \
      --wvs-dir /home/user/wvs_data --out src/data/markets
"""

import argparse
import json
import math
import os
from datetime import date

import numpy as np
import pandas as pd
from sklearn.metrics import adjusted_rand_score, silhouette_score
from sklearn.mixture import GaussianMixture

SEED = 472

# ---------------------------------------------------------------------------
# Item bank: every item used in indices or in agent grounding.
# scale: (min, max); reverse=True means the lowest code is the "most" end.
# text: short first-person-ready wording, paraphrasing the WVS-7 questionnaire.
# ---------------------------------------------------------------------------
ITEMS = {
    "Q1": dict(text="How important is family in your life?", options=["Very important", "Rather important", "Not very important", "Not at all important"], scale=(1, 4), reverse=True),
    "Q2": dict(text="How important are friends in your life?", options=["Very important", "Rather important", "Not very important", "Not at all important"], scale=(1, 4), reverse=True),
    "Q3": dict(text="How important is leisure time in your life?", options=["Very important", "Rather important", "Not very important", "Not at all important"], scale=(1, 4), reverse=True),
    "Q5": dict(text="How important is work in your life?", options=["Very important", "Rather important", "Not very important", "Not at all important"], scale=(1, 4), reverse=True),
    "Q6": dict(text="How important is religion in your life?", options=["Very important", "Rather important", "Not very important", "Not at all important"], scale=(1, 4), reverse=True),
    "Q8": dict(text="Is independence an important quality for children to learn?", options=["Mentioned", "Not mentioned"], scale=(1, 2), reverse=True),
    "Q11": dict(text="Is imagination an important quality for children to learn?", options=["Mentioned", "Not mentioned"], scale=(1, 2), reverse=True),
    "Q13": dict(text="Is thrift, saving money and things, an important quality for children to learn?", options=["Mentioned", "Not mentioned"], scale=(1, 2), reverse=True),
    "Q46": dict(text="Taking all things together, how happy are you?", options=["Very happy", "Rather happy", "Not very happy", "Not at all happy"], scale=(1, 4), reverse=True),
    "Q47": dict(text="All in all, how would you describe your state of health these days?", options=["Very good", "Good", "Fair", "Poor", "Very poor"], scale=(1, 5), reverse=True),
    "Q48": dict(text="How much freedom of choice and control do you feel you have over the way your life turns out? (1 none at all - 10 a great deal)", options=None, scale=(1, 10), reverse=False),
    "Q49": dict(text="All things considered, how satisfied are you with your life as a whole these days? (1 completely dissatisfied - 10 completely satisfied)", options=None, scale=(1, 10), reverse=False),
    "Q50": dict(text="How satisfied are you with the financial situation of your household? (1 completely dissatisfied - 10 completely satisfied)", options=None, scale=(1, 10), reverse=False),
    "Q57": dict(text="Generally speaking, would you say that most people can be trusted or that you need to be very careful in dealing with people?", options=["Most people can be trusted", "Need to be very careful"], scale=(1, 2), reverse=True),
    "Q66": dict(text="How much confidence do you have in the press?", options=["A great deal", "Quite a lot", "Not very much", "None at all"], scale=(1, 4), reverse=True),
    "Q67": dict(text="How much confidence do you have in television?", options=["A great deal", "Quite a lot", "Not very much", "None at all"], scale=(1, 4), reverse=True),
    "Q77": dict(text="How much confidence do you have in major companies?", options=["A great deal", "Quite a lot", "Not very much", "None at all"], scale=(1, 4), reverse=True),
    "Q111": dict(text="Which comes closer to your view: protecting the environment should be given priority, or economic growth and jobs should be the top priority?", options=["Protecting the environment", "Economic growth and jobs"], scale=(1, 2), reverse=True),
    "Q142": dict(text="How much do you worry about losing your job or not finding a job?", options=["Very much", "A good deal", "Not much", "Not at all"], scale=(1, 4), reverse=True),
    "Q143": dict(text="How much do you worry about not being able to give your children a good education?", options=["Very much", "A good deal", "Not much", "Not at all"], scale=(1, 4), reverse=True),
    "Q154": dict(text="If you had to choose, which one of these would you say is most important?", options=["Maintaining order in the nation", "Giving people more say in important government decisions", "Fighting rising prices", "Protecting freedom of speech"], scale=(1, 4), reverse=False, nominal=True),
    "Q155": dict(text="And which would be the next most important?", options=["Maintaining order in the nation", "Giving people more say in important government decisions", "Fighting rising prices", "Protecting freedom of speech"], scale=(1, 4), reverse=False, nominal=True),
    "Q158": dict(text="Science and technology are making our lives healthier, easier, and more comfortable. (1 completely disagree - 10 completely agree)", options=None, scale=(1, 10), reverse=False),
    "Q159": dict(text="Because of science and technology, there will be more opportunities for the next generation. (1 completely disagree - 10 completely agree)", options=None, scale=(1, 10), reverse=False),
    "Q163": dict(text="All things considered, is the world better off or worse off because of science and technology? (1 a lot worse off - 10 a lot better off)", options=None, scale=(1, 10), reverse=False),
    "Q164": dict(text="How important is God in your life? (1 not at all important - 10 very important)", options=None, scale=(1, 10), reverse=False),
    "Q171": dict(text="Apart from weddings and funerals, how often do you attend religious services?", options=["More than once a week", "Once a week", "Once a month", "Only on special holy days", "Once a year", "Less often", "Never"], scale=(1, 7), reverse=True),
    "Q201": dict(text="How often do you use a daily newspaper to learn what is going on?", options=["Daily", "Weekly", "Monthly", "Less than monthly", "Never"], scale=(1, 5), reverse=True),
    "Q202": dict(text="How often do you use TV news to learn what is going on?", options=["Daily", "Weekly", "Monthly", "Less than monthly", "Never"], scale=(1, 5), reverse=True),
    "Q206": dict(text="How often do you use the internet to learn what is going on?", options=["Daily", "Weekly", "Monthly", "Less than monthly", "Never"], scale=(1, 5), reverse=True),
    "Q207": dict(text="How often do you use social media (Facebook, Twitter, etc.) to learn what is going on?", options=["Daily", "Weekly", "Monthly", "Less than monthly", "Never"], scale=(1, 5), reverse=True),
    "Q286": dict(text="During the past year, did your family save money, just get by, spend some savings, or spend savings and borrow money?", options=["Saved money", "Just got by", "Spent some savings", "Spent savings and borrowed money"], scale=(1, 4), reverse=True),
    "Q287": dict(text="Would you describe yourself as belonging to the upper, upper middle, lower middle, working or lower class?", options=["Upper class", "Upper middle class", "Lower middle class", "Working class", "Lower class"], scale=(1, 5), reverse=True),
    "Q288": dict(text="On a scale of incomes where 1 is the lowest group and 10 the highest in your country, which group is your household in?", options=None, scale=(1, 10), reverse=False),
}

# Proxy indices. Each item is rescaled to 0-1 so that 1 = "more" of the index.
# 'flip' inverts an item's 0-1 direction inside this index only.
INDICES = {
    "wellbeing": dict(label="Wellbeing and health", items=["Q46", "Q47", "Q49"], note="Self-rated happiness, health and life satisfaction"),
    "financial_security": dict(label="Financial security", items=["Q50", "Q286", "Q287", "Q288"], note="Household financial satisfaction, saving, class and income"),
    "economic_anxiety": dict(label="Economic anxiety", items=["Q142", "Q143"], note="Worry about jobs and children's education"),
    "scepticism": dict(label="Institutional scepticism", items=["Q57", "Q66", "Q67", "Q77"], flip=["Q57", "Q66", "Q67", "Q77"], note="Low interpersonal trust and low confidence in press, TV and major companies (proxy for ad/claim scepticism)"),
    "religiosity": dict(label="Religiosity", items=["Q6", "Q164", "Q171"], note="Importance of religion and God, attendance"),
    "postmaterialism": dict(label="Post-materialism", items=["Y002"], note="Inglehart 4-item post-materialism index (Y002, derived from Q154/Q155: materialist, mixed, post-materialist)"),
    "agency": dict(label="Felt control", items=["Q48"], note="Freedom of choice and control over one's life"),
    "science_optimism": dict(label="Science optimism", items=["Q158", "Q159", "Q163"], note="Belief that science and technology improve life"),
    "digital": dict(label="Digital media reliance", items=["Q206", "Q207"], note="Internet and social media as information sources"),
    "leisure": dict(label="Leisure orientation", items=["Q3", "Q2"], note="Importance of leisure and friends"),
    # binary traits: profile descriptors only, never segmentation features
    "eco_priority": dict(label="Environmental priority", items=["Q111"], note="Environment over growth (binary)"),
    "thrift": dict(label="Thrift", items=["Q13"], note="Names thrift as a key value (binary)"),
    "independence": dict(label="Values independence", items=["Q8", "Q11"], note="Names independence / imagination as key values"),
}
GMM_FEATURES = ["wellbeing", "financial_security", "economic_anxiety", "scepticism", "religiosity",
                "agency", "science_optimism", "digital", "leisure"]
# coarse (<= 3 level) indices: profile descriptors only, never segmentation features
TRAITS = ["postmaterialism", "eco_priority", "thrift", "independence"]

US_REGION = {
    "Northeast": "CT ME MA NH RI VT NJ NY PA",
    "Midwest": "IL IN MI OH WI IA KS MN MO NE ND SD",
    "South": "DE DC FL GA MD NC SC VA WV AL KY MS TN AR LA OK TX",
    "West": "AZ CO ID MT NV NM UT WY AK CA HI OR WA",
}
US_STATE_ORDER = ("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH "
                  "NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC").split()

MARKETS = {
    "PAK": dict(
        name="Pakistan", file="pak.csv", currency="PKR",
        region_codes={586002: "Balochistan", 586003: "Khyber Pakhtunkhwa", 586004: "Punjab (incl. ICT)", 586005: "Sindh"},
        census_source="Pakistan Bureau of Statistics, 7th Population and Housing Census 2023: Table 4 (single-year age by sex and rural/urban, national) and Table 11 (province totals).",
    ),
    "USA": dict(
        name="United States", file="usa.csv", currency="USD",
        region_codes=None,
        census_source="US Census Bureau, 2020 Census apportionment/resident population by region; age, sex and education calibration inherited from the WVS-7 US weight (W_WEIGHT).",
    ),
}
# Markets added from the full WVS-7 file after the country screen
# (scripts/market_pipeline/screen_markets.py). They use the WVS calibration
# weight as supplied; census raking can be added per market later.
WVS_WEIGHT_NOTE = "WVS-7 calibration weight (W_WEIGHT) as supplied by the national survey team; no extra census raking yet."
for _code, _name, _cur in [("IND", "India", "INR"), ("BGD", "Bangladesh", "BDT"), ("IDN", "Indonesia", "IDR"),
                           ("EGY", "Egypt", "EGP"), ("TUR", "Turkey", "TRY"), ("MYS", "Malaysia", "MYR"),
                           ("GBR", "United Kingdom", "GBP")]:
    MARKETS[_code] = dict(name=_name, wvs7=_code, currency=_cur, census_source=WVS_WEIGHT_NOTE)
REGIONS_PATH = os.path.join(os.path.dirname(__file__), "regions.json")
_WVS7_CACHE = {}


def load_raw(cfg, wvs_dir):
    if "file" in cfg:
        return pd.read_csv(os.path.join(wvs_dir, cfg["file"]), low_memory=False)
    if "all" not in _WVS7_CACHE:
        _WVS7_CACHE["all"] = pd.read_csv(os.path.join(wvs_dir, "wvs7.csv"), low_memory=False)
    d = _WVS7_CACHE["all"]
    return d[d["B_COUNTRY_ALPHA"] == cfg["wvs7"]].reset_index(drop=True)

AGE_BANDS = [("18-29", 18, 29), ("30-44", 30, 44), ("45-59", 45, 59), ("60+", 60, 200)]


def age_band(a):
    if pd.isna(a) or a < 18:
        return None
    for name, lo, hi in AGE_BANDS:
        if lo <= a <= hi:
            return name
    return None


def clean(series):
    s = pd.to_numeric(series, errors="coerce")
    return s.where(s >= 0)


def item01(df, code):
    """Rescale item to 0-1 where 1 = the 'more' end (after reverse)."""
    if code == "Y002":
        v = clean(df["Y002"])
        return (v.where((v >= 1) & (v <= 3)) - 1) / 2.0
    spec = ITEMS[code]
    lo, hi = spec["scale"]
    s = clean(df[code])
    if code == "Q111":
        s = s.where(s <= 2)
    s = s.where((s >= lo) & (s <= hi))
    v = (s - lo) / (hi - lo)
    return 1 - v if spec["reverse"] else v


def cronbach_alpha(mat):
    m = mat.dropna()
    k = m.shape[1]
    if k < 2 or len(m) < 10:
        return None
    var_items = m.var(axis=0, ddof=1).sum()
    var_total = m.sum(axis=1).var(ddof=1)
    if var_total == 0:
        return None
    return float(k / (k - 1) * (1 - var_items / var_total))


def wmean(x, w):
    return float(np.sum(x * w) / np.sum(w))


def wstd(x, w):
    m = wmean(x, w)
    return float(math.sqrt(np.sum(w * (x - m) ** 2) / np.sum(w)))


def rake(df, base_w, margins, max_iter=200, tol=1e-6, trim=(0.2, 5.0)):
    """Iterative proportional fitting to marginal targets.
    margins: {column: {category: share}} (shares sum to 1 over present categories)."""
    w = base_w.astype(float).copy()
    w = w / w.mean()
    for it in range(max_iter):
        max_dev = 0.0
        for col, targets in margins.items():
            tot = w.sum()
            for cat, share in targets.items():
                mask = (df[col] == cat).values
                cur = w[mask].sum() / tot
                if cur > 0:
                    w[mask] *= share / cur
                    max_dev = max(max_dev, abs(cur - share))
            w = np.clip(w / w.mean(), trim[0], trim[1])
        if max_dev < tol:
            break
    w = w / w.mean()
    deff = float(len(w) * np.sum(w ** 2) / np.sum(w) ** 2)
    return w, it + 1, deff


def weighted_pca(X, w, var_target=0.80):
    mu = np.average(X, axis=0, weights=w)
    Xc = X - mu
    cov = (Xc * w[:, None]).T @ Xc / w.sum()
    vals, vecs = np.linalg.eigh(cov)
    order = np.argsort(vals)[::-1]
    vals, vecs = vals[order], vecs[:, order]
    # sign convention: largest absolute loading positive
    for j in range(vecs.shape[1]):
        if vecs[np.argmax(np.abs(vecs[:, j])), j] < 0:
            vecs[:, j] *= -1
    explained = vals / vals.sum()
    k = int(np.searchsorted(np.cumsum(explained), var_target) + 1)
    k = max(3, min(k, len(vals)))
    return mu, vecs[:, :k], vals[:k], explained


def fit_gmm(Z, w, ks=range(2, 8), min_share=0.08, stable_ari=0.70, rng=None):
    """GMM on a weight-proportional resample (sklearn has no sample weights).
    BIC alone keeps falling on ordinal survey data, so k is the largest value in
    3..6 that is bootstrap-stable (mean ARI >= stable_ari) with every segment >=
    min_share of the weighted market; BIC breaks ties and is reported."""
    n = len(Z)
    p = w / w.sum()
    idx = rng.choice(n, size=3 * n, replace=True, p=p)
    Zr = Z[idx]
    boots = [rng.choice(n, size=3 * n, replace=True, p=p) for _ in range(5)]
    results = []
    for k in ks:
        g = GaussianMixture(n_components=k, covariance_type="full", n_init=6, random_state=SEED, reg_covar=1e-4)
        g.fit(Zr)
        labels = g.predict(Z)
        shares = np.array([w[labels == c].sum() for c in range(k)]) / w.sum()
        sil = float(silhouette_score(Z, labels)) if len(set(labels)) > 1 else -1
        aris = []
        for b, ib in enumerate(boots):
            gb = GaussianMixture(n_components=k, covariance_type="full", n_init=3, random_state=SEED + b + 1, reg_covar=1e-4).fit(Z[ib])
            aris.append(adjusted_rand_score(labels, gb.predict(Z)))
        results.append(dict(k=k, gmm=g, bic=float(g.bic(Zr)), min_share=float(shares.min()), sil=sil,
                            stability_ari=float(np.mean(aris))))
    ok = [r for r in results if 3 <= r["k"] <= 6 and r["min_share"] >= min_share and r["stability_ari"] >= stable_ari]
    if ok:
        best = max(ok, key=lambda r: (r["k"], -r["bic"]))
    else:
        cand = [r for r in results if 3 <= r["k"] <= 6 and r["min_share"] >= min_share] or results
        best = max(cand, key=lambda r: r["stability_ari"])
    return best, results


def nn(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) or (not isinstance(v, str) and pd.isna(v)) else v


def describe_segment(z):
    """Short data-driven descriptor from the most distinctive indices."""
    order = sorted(z.items(), key=lambda kv: -abs(kv[1]))
    parts = []
    for name, val in order[:3]:
        if abs(val) < 0.25:
            continue
        parts.append(("high " if val > 0 else "low ") + INDICES[name]["label"].lower())
    return ", ".join(parts) or "close to market average"


def build(market_code, wvs_dir, out_dir, census_dir, n_agents=1500):
    cfg = MARKETS[market_code]
    rng = np.random.default_rng(SEED)
    raw = load_raw(cfg, wvs_dir)
    df = pd.DataFrame(index=raw.index)

    # ---- demographics
    df["age"] = clean(raw["Q262"])
    df["age_band"] = df["age"].map(age_band)
    df["sex"] = clean(raw["Q260"]).map({1: "male", 2: "female"})
    df["urban"] = clean(raw["H_URBRURAL"]).map({1: "urban", 2: "rural"})
    df["education"] = clean(raw["Q275R"]).map({1: "lower", 2: "middle", 3: "higher"})
    inc = clean(raw["Q288"])
    df["income"] = pd.cut(inc, [0, 3, 6, 10], labels=["low", "middle", "high"]).astype(object)
    df["employment"] = clean(raw["Q279"]).map({1: "full-time", 2: "part-time", 3: "self-employed", 4: "retired", 5: "homemaker", 6: "student", 7: "unemployed", 8: "other"})
    df["married"] = clean(raw["Q273"]).map(lambda v: None if pd.isna(v) else ("married/partnered" if v in (1, 2) else "single/other"))
    df["household_size"] = clean(raw["Q270"])
    if market_code == "PAK":
        df["region"] = clean(raw["N_REGION_ISO"]).map(cfg["region_codes"])
    elif market_code != "USA":
        reg = json.load(open(REGIONS_PATH))[market_code]
        df["region"] = clean(raw[reg["column"]]).map(lambda c: None if pd.isna(c) else reg["map"].get(str(int(c))))
    else:
        code = clean(raw["N_REGION_ISO"])
        st = code.map(lambda c: None if pd.isna(c) else (US_STATE_ORDER[int(c) - 840001] if 840001 <= c <= 840051 else None))
        reg = {s: r for r, ss in US_REGION.items() for s in ss.split()}
        df["state"] = st
        df["region"] = st.map(reg)

    # ---- items and indices
    item_cols = list(ITEMS.keys()) + ["Y002"]
    items01 = pd.DataFrame({c: item01(raw, c) for c in item_cols if c in raw})
    index_meta = {}
    for name, spec in INDICES.items():
        cols = [c for c in spec["items"] if c in items01]
        m = items01[cols].copy()
        for c in spec.get("flip", []):
            m[c] = 1 - m[c]
        df[name] = m.mean(axis=1, skipna=True)
        a = cronbach_alpha(m.dropna(axis=1, how="all"))
        index_meta[name] = dict(label=spec["label"], items=cols, note=spec["note"], alpha=None if a is None else round(a, 3),
                                flip=spec.get("flip", []))

    keep = df["age_band"].notna() & df["sex"].notna() & (df[GMM_FEATURES].isna().sum(axis=1) <= 3)
    df = df[keep].copy()
    raw = raw.loc[df.index]
    items01 = items01.loc[df.index]

    # ---- weights
    if market_code == "PAK":
        tgt = json.load(open(os.path.join(census_dir, "pak_targets_age_sex_urban.json")))
        prov_tot = {"Punjab (incl. ICT)": 127333305 + 2283244, "Sindh": 55638409, "Khyber Pakhtunkhwa": 40641120, "Balochistan": 14562011}
        s = sum(prov_tot.values())
        margins = {
            "age_band": tgt["age"],
            "sex": tgt["sex"],
            "urban": {"urban": tgt["urban"], "rural": 1 - tgt["urban"]},
            "region": {k: v / s for k, v in prov_tot.items()},
        }
        df["urban"] = df["urban"].fillna("rural")
        df["region"] = df["region"].fillna("Punjab (incl. ICT)")
        base = np.ones(len(df))
    elif market_code != "USA":
        margins = {}
        base = clean(raw["W_WEIGHT"]).fillna(1).values
        base = np.clip(base / base.mean(), 0.2, 5.0)
    else:
        pops = {"Northeast": 57609148, "Midwest": 68985454, "South": 126266107, "West": 78588572}
        s = sum(pops.values())
        margins = {"region": {k: v / s for k, v in pops.items()}}
        df["region"] = df["region"].fillna("South")
        base = clean(raw["W_WEIGHT"]).fillna(1).values
    w, iters, deff = rake(df, base, margins)
    df["weight"] = w
    calib = {}
    for col, targets in margins.items():
        calib[col] = {cat: dict(target=round(t, 4),
                                sample=round(float((df[col] == cat).mean()), 4),
                                weighted=round(float(w[(df[col] == cat).values].sum() / w.sum()), 4))
                      for cat, t in targets.items()}

    # ---- impute remaining index gaps with weighted mean, standardise
    zstats = {}
    for f in GMM_FEATURES:
        x = df[f].values.astype(float)
        mask = ~np.isnan(x)
        mu = wmean(x[mask], w[mask])
        df[f] = np.where(mask, x, mu)
        sd = wstd(df[f].values, w)
        zstats[f] = dict(mean=round(mu, 5), sd=round(sd, 5))
    X = np.column_stack([(df[f].values - zstats[f]["mean"]) / zstats[f]["sd"] for f in GMM_FEATURES])

    # ---- PCA + GMM
    mu, comps, eig, explained = weighted_pca(X, w)
    Z = (X - mu) @ comps
    best, trials = fit_gmm(Z, w, rng=rng)
    g = best["gmm"]
    post = g.predict_proba(Z)
    labels = post.argmax(axis=1)
    k = best["k"]

    # order segments by size
    sizes = np.array([w[labels == c].sum() for c in range(k)]) / w.sum()
    order = list(np.argsort(-sizes))
    remap = {old: new for new, old in enumerate(order)}
    labels = np.array([remap[l] for l in labels])
    post = post[:, order]
    df["segment"] = labels

    segments = []
    for c in range(k):
        m = labels == c
        wc = w[m]
        zprof = {f: round(wmean(X[m, i], wc), 3) for i, f in enumerate(GMM_FEATURES)}
        raw_means = {f: round(wmean(df.loc[m, f].values, wc), 3) for f in GMM_FEATURES}
        traits = {t: round(wmean(df.loc[m, t].fillna(df[t].mean()).values, wc), 3) for t in TRAITS}

        def dist(col):
            vc = df.loc[m].groupby(col)["weight"].sum()
            return {str(kk): round(float(v / vc.sum()), 3) for kk, v in vc.items()}

        segments.append(dict(
            id=f"{market_code}-S{c + 1}",
            share=round(float(wc.sum() / w.sum()), 4),
            n_respondents=int(m.sum()),
            descriptor=describe_segment(zprof),
            index_z=zprof,
            index_mean=raw_means,
            traits=traits,
            demographics=dict(age_band=dist("age_band"), sex=dist("sex"), urban=dist("urban"), education=dist("education"),
                              income=dist("income"), region=dist("region"), employment=dist("employment")),
            mean_posterior=round(float(post[m, c].mean()), 3),
        ))

    # ---- synthetic agents (k-NN item-wise donor mixing inside segment x cell)
    df["cell"] = df["age_band"] + "|" + df["sex"] + "|" + df["urban"].fillna("na")
    raw_items = pd.DataFrame({c: clean(raw[c]) for c in item_cols if c in raw}, index=df.index)
    p = w / w.sum()
    picks = rng.choice(len(df), size=n_agents, replace=True, p=p)
    agents = []
    for j, i in enumerate(picks):
        row = df.iloc[i]
        same = np.where((labels == labels[i]) & (df["cell"].values == row["cell"]))[0]
        if len(same) < 6:
            same = np.where(labels == labels[i])[0]
        d = np.linalg.norm(X[same] - X[i], axis=1)
        nbrs = same[np.argsort(d)[1:6]] if len(same) > 6 else same
        answers = {}
        for c in raw_items.columns:
            donor = nbrs[rng.integers(len(nbrs))]
            v = raw_items.iloc[donor][c]
            if pd.isna(v):
                v = raw_items.iloc[i][c]
            answers[c] = None if pd.isna(v) else int(v)
        # indices recomputed from the mixed answers so they stay consistent
        tmp = pd.DataFrame([answers]).astype(float)
        idx_vals = {}
        for name, spec in INDICES.items():
            vals = []
            for c in spec["items"]:
                if c not in tmp:
                    continue
                v = item01(tmp, c).iloc[0]
                if c in spec.get("flip", []):
                    v = 1 - v
                if not pd.isna(v):
                    vals.append(v)
            idx_vals[name] = round(float(np.mean(vals)), 3) if vals else (zstats[name]["mean"] if name in zstats else None)
        xz = np.array([(idx_vals[f] - zstats[f]["mean"]) / zstats[f]["sd"] for f in GMM_FEATURES])
        pz = g.predict_proba(((xz - mu) @ comps)[None, :])[0][order]
        age = int(row["age"]) + int(rng.integers(-2, 3))
        lo = next(lo for nm, lo, hi in AGE_BANDS if nm == row["age_band"])
        hi = next(hi for nm, lo, hi in AGE_BANDS if nm == row["age_band"])
        agents.append(dict(
            id=f"{market_code}-A{j + 1:04d}",
            segment=int(pz.argmax()),
            segment_posterior=[round(float(v), 3) for v in pz],
            age=int(min(max(age, lo), min(hi, 85))),
            age_band=row["age_band"], sex=row["sex"], urban=nn(row["urban"]), region=nn(row["region"]),
            education=nn(row["education"]), income=nn(row["income"]), employment=nn(row["employment"]),
            married=nn(row["married"]),
            household_size=None if pd.isna(row["household_size"]) else int(row["household_size"]),
            indices=idx_vals, answers=answers,
        ))

    pack = dict(
        market=market_code, name=cfg["name"], currency=cfg["currency"], built=str(date.today()),
        source=dict(
            survey="World Values Survey Wave 7 (2017-2022), v6.0. Haerpfer et al. (2022). Microdata not redistributed; this pack holds derived aggregates and synthetic agents only.",
            fieldwork_n=int(keep.shape[0]), used_n=int(len(df)),
            census=cfg["census_source"],
        ),
        calibration=dict(method="Raking (IPF), weights trimmed to [0.2, 5] x mean" if margins else "WVS-7 calibration weight (W_WEIGHT), trimmed to [0.2, 5] x mean", iterations=iters, design_effect=round(deff, 3),
                         effective_n=int(len(df) / deff), margins=calib),
        items=ITEMS,
        indices=index_meta,
        features=GMM_FEATURES,
        traits=TRAITS,
        standardisation=zstats,
        pca=dict(mean=[round(float(v), 5) for v in mu], components=[[round(float(v), 5) for v in row] for row in comps.T],
                 eigenvalues=[round(float(v), 4) for v in eig], explained=[round(float(v), 4) for v in explained],
                 loadings={f: [round(float(comps[i, j] * math.sqrt(eig[j])), 3) for j in range(comps.shape[1])] for i, f in enumerate(GMM_FEATURES)}),
        segmentation=dict(
            method="Gaussian mixture (full covariance) on weighted PCA scores; k = largest of 3-6 that is bootstrap-stable (ARI >= 0.70 over 5 resamples) with every segment >= 8% of the weighted market",
            k=k, silhouette=round(best["sil"], 3), stability_ari=round(best["stability_ari"], 3),
            trials=[dict(k=t["k"], bic=round(t["bic"], 1), min_share=round(t["min_share"], 3), silhouette=round(t["sil"], 3), stability_ari=round(t["stability_ari"], 3)) for t in trials],
            gmm=dict(weights=[round(float(g.weights_[o]), 5) for o in order],
                     means=[[round(float(v), 5) for v in g.means_[o]] for o in order],
                     covariances=[[[round(float(v), 6) for v in r] for r in g.covariances_[o]] for o in order]),
        ),
        segments=segments,
        agents=agents,
    )
    labels_path = os.path.join(os.path.dirname(__file__), "segment_labels.json")
    if os.path.exists(labels_path):
        names = json.load(open(labels_path))
        for sgm in pack["segments"]:
            sgm.update(names.get(sgm["id"], {}))
    os.makedirs(out_dir, exist_ok=True)
    agents_out = pack.pop("agents")
    path = os.path.join(out_dir, f"{market_code.lower()}.json")
    with open(path, "w") as fh:
        json.dump(pack, fh, indent=1, allow_nan=False)
    with open(os.path.join(out_dir, f"{market_code.lower()}.agents.json"), "w") as fh:
        json.dump(agents_out, fh, separators=(",", ":"), allow_nan=False)
    pack["agents"] = agents_out
    return pack, path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wvs-dir", default="/home/user/wvs_data")
    ap.add_argument("--census-dir", default=os.path.join(os.path.dirname(__file__), "census"))
    ap.add_argument("--out", default="src/data/markets")
    ap.add_argument("--agents", type=int, default=1500)
    ap.add_argument("--only", default="", help="comma-separated market codes")
    a = ap.parse_args()
    for m in (a.only.split(",") if a.only else MARKETS):
        pack, path = build(m, a.wvs_dir, a.out, a.census_dir, a.agents)
        seg = pack["segmentation"]
        print(f"{m}: n={pack['source']['used_n']} deff={pack['calibration']['design_effect']} k={seg['k']} "
              f"sil={seg['silhouette']} ari={seg['stability_ari']} -> {path} ({os.path.getsize(path) // 1024} KB)")
        print("  alphas:", {k: v["alpha"] for k, v in pack["indices"].items()})
        print("  pca explained:", pack["pca"]["explained"][:6])
        for t in seg["trials"]:
            print("   ", t)
        for s in pack["segments"]:
            print(f"  {s['id']} {s.get('name','')} {s['share']:.1%} n={s['n_respondents']} post={s['mean_posterior']} :: {s['descriptor']}")


if __name__ == "__main__":
    main()

# Market pack pipeline

This pipeline builds the per-market data the app uses: segments, a human-to-segment classifier and synthetic agents. It runs offline in Python (pandas, numpy, scikit-learn) from World Values Survey Wave 7 microdata.

## Licence
WVS data is licensed for non-commercial research only and may not be redistributed. The raw CSV is **never** committed to this repository.

The outputs in `src/data/markets/` contain only:
- aggregates (segment profiles, means, model parameters), and
- *synthetic* agents.

Each synthetic agent's answers are mixed item by item from 5 nearest neighbours in the same segment and demographic cell. In a check, none of the 3,000 agents reproduces any respondent's full answer vector; the median best overlap is about 70%.

## Steps
1. **Proxy indices** (0–1) from WVS items, with Cronbach's alpha. See `INDICES` in the script.
2. **Calibration.** Raking (IPF), with weights trimmed to [0.2, 5]:
   - Pakistan: to Census 2023 adult age band, sex, urban/rural and province shares (`census/pak_targets_age_sex_urban.json`, from PBS Table 4 and Table 11).
   - US: starts from the WVS-supplied calibration weight, then rakes to 2020 Census region populations.
3. **Weighted PCA** on standardised indices, keeping components up to 80% of variance (minimum 3).
4. **Gaussian mixture** on the PCA scores, fitted on a weight-proportional resample. k is the largest value in 3..6 that is bootstrap-stable (mean ARI ≥ 0.70) with every segment at least 8% of the weighted market. The output also reports BIC and silhouette for k = 2..7.
5. **Segment profiles and names.** Profiles come from the data. Names come from `segment_labels.json`; segment ids are deterministic (fixed seed, ordered by size).
6. **Synthetic agents** (1,500 per market). Each agent has demographics, raw item answers, recomputed indices and a GMM posterior.

## Run
```
python3 scripts/market_pipeline/build_market_pack.py --wvs-dir /path/to/wvs_country_csvs
```
`--wvs-dir` must contain `pak.csv` and `usa.csv`: the rows of the WVS-7 cross-national CSV v6.0 where B_COUNTRY_ALPHA is PAK or USA.

## Citation
Haerpfer, C., Inglehart, R., Moreno, A., Welzel, C., Kizilova, K., Diez-Medrano, J., Lagos, M., Norris, P., Ponarin, E. & Puranen, B. (eds.) (2022). *World Values Survey: Round Seven – Country-Pooled Datafile Version 6.0.* Madrid, Spain & Vienna, Austria: JD Systems Institute & WVSA Secretariat.

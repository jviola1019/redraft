"""Age-specific nearest-neighbor transitions for paired QB snaps and games."""
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import qb_rank_hindcast as rank
from forecast_audit import summarize


def paths(panel, origin):
    fit = rank.fit_slice(panel, origin)
    columns = list(rank.TARGETS)
    fit.loc[:, columns] = fit[columns].astype(float)
    for col in columns:
        fit[col] = fit[col] * 16 / fit.year.map(rank.scheduled_games)
    rng = np.random.default_rng(np.random.SeedSequence([rank.SEED, origin]))
    rookie = fit.loc[fit.age.eq(0)].sort_values("pfrId")[columns].to_numpy()
    draws = np.empty((rank.DRAWS, 5, 2))
    draws[:, 0] = rookie[rng.integers(len(rookie), size=rank.DRAWS)]
    sizes = []
    for age in range(1, 5):
        previous = fit.loc[fit.age.eq(age-1), ["pfrId", "snaps"]].rename(columns={"snaps": "prior"})
        current = fit.loc[fit.age.eq(age), ["pfrId", *columns]]
        pair = previous.merge(current, on="pfrId", validate="one_to_one").sort_values("pfrId")
        if pair.empty:
            raise ValueError(f"No complete age {age} transitions before {origin}")
        prior = pair.prior.to_numpy()
        next_values = pair[columns].to_numpy()
        k = int(np.ceil(np.sqrt(len(pair))))
        sizes.append(len(pair))
        for value in np.unique(draws[:, age-1, 0]):
            mask = draws[:, age-1, 0] == value
            distance = np.abs(prior - value)
            radius = np.partition(distance, k-1)[k-1]
            pool = np.flatnonzero(distance <= radius)
            draws[mask, age] = next_values[rng.choice(pool, size=mask.sum())]
    return draws, sizes


def summarize_group(rows, key):
    result = {}
    groups = sorted({row["cohort"] for row in rows})
    for kind in rank.TARGETS:
        candidate = summarize([row["candidate"][kind] for row in rows])
        control = summarize([row[key][kind] for row in rows])
        rng = np.random.default_rng(rank.SEED)
        deltas = [np.array([row["candidate"][kind]["crps"] - row[key][kind]["crps"]
                    for row in rows if row["cohort"] == cohort]) for cohort in groups]
        samples = [rng.choice(delta, size=(5000,len(delta)), replace=True) for delta in deltas]
        result[kind] = dict(candidate=candidate, baseline=control, pairedCrps=float(np.concatenate(deltas).mean()),
                            paired95=np.quantile(np.concatenate(samples, axis=1).mean(axis=1), [.025,.975]).tolist())
    return result


def main():
    raw = rank.fy.RAW
    annual, _, _ = rank.fy.load_annual(2013, 2025)
    combine = pd.read_csv(raw / "combine.csv", low_memory=False)
    qbs = combine.loc[combine.pos.eq("QB") & combine.season.between(2009, 2021) & combine.pfr_id.notna()]
    panel = rank.panel_for(qbs, annual, 2025)
    source = rank.A / "qb_rank_hindcast_predictions.json"
    controls = json.loads(source.read_text())["draftTime"]
    rows, support = [], {}
    for cohort in rank.ORIGINS:
        draws, support[cohort] = paths(panel, cohort)
        exposure = rank.origin_games(cohort, False)
        for ctrl in (r for r in controls if r["cohort"] == cohort):
            actual = panel.loc[panel.pfrId.eq(ctrl["pfrId"]) & panel.cohort.eq(cohort)].sort_values("age")
            if actual[list(rank.TARGETS)].to_dict("list") != ctrl["actualAnnual"]:
                raise ValueError("Source and comparator observations differ")
            row = {k:ctrl[k] for k in ("cohort","pfrId","comparison","frozen2018") if k in ctrl}
            row["candidate"] = {k:rank.score(draws, exposure, actual[k].sum(), k) for k in rank.TARGETS}
            rows.append(row)
    early = summarize_group([r for r in rows if r["cohort"] < 2018], "comparison")
    later = summarize_group([r for r in rows if r["cohort"] >= 2018], "comparison")
    frozen = summarize_group([r for r in rows if r["cohort"] == 2018], "frozen2018")
    reference = json.loads((rank.A / "forecast_audit.json").read_text())["subgroups"]["QB"]
    checks = {}
    for k in rank.TARGETS:
        if frozen[k]["baseline"] != reference[k]:
            raise ValueError("Frozen control did not reproduce")
        ci = frozen[k]["candidate"]["interval95"]
        checks[k] = dict(earlyCrps=early[k]["paired95"][1]<0, laterCrps=later[k]["paired95"][1]<0,
                         coverage=ci["coverage"] >= .90,
                         intervalScore=ci["meanIntervalScore"] <= reference[k]["interval95"]["meanIntervalScore"])
    inputs = [HERE/"PROTOCOL.md", Path(__file__), source, rank.A/"forecast_audit.json",
              rank.A/"qb_rank_hindcast.py",rank.A/"qb_five_year_hindcast.py",rank.A/"forecast_audit.py",
              rank.A/"five_year.py",raw/"combine.csv",raw/"games.csv",*sorted(raw.glob("snap_counts_20*.csv"))]
    report = dict(seed=rank.SEED, draws=rank.DRAWS, support=support, early=early, later=later,
                  frozen2018=frozen, criteria=checks, advance=all(all(x.values()) for x in checks.values()),
                  inputs={str(p.relative_to(rank.A.parent)):hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs},
                  predictions=[dict(cohort=r["cohort"],pfrId=r["pfrId"],candidate=r["candidate"]) for r in rows])
    (HERE/"results.json").write_text(json.dumps(report, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    main()

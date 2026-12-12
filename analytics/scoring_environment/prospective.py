"""Freeze and score the 2026 remaining regular-season total/shutout forecasts."""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

try:
    from . import review
except ImportError:
    import review

HERE = Path(__file__).resolve().parent
FIRST_DATE = "2026-12-13"


def fixture_features(history, source):
    games = pd.read_csv(source, low_memory=False)
    schedule = games.loc[games.season.eq(2026) & games.game_type.eq("REG"),
                         ["game_id", "gameday", "home_team", "away_team"]].copy()
    if len(schedule) != 272 or schedule.game_id.duplicated().any():
        raise ValueError("Incomplete or ambiguous 2026 schedule")
    prior = history.loc[history.season.eq(2025)]
    records = pd.concat([pd.DataFrame({"team":prior[side+"_team"], "total":prior.total,
        "margin": sign * prior.margin}) for side,sign in (("home",1),("away",-1))])
    averages = records.groupby("team").mean()
    pace = np.zeros(len(schedule))
    for side in ("home", "away"):
        teams = schedule[side+"_team"].replace(review.scores.ALIASES)
        schedule[side+"_team"] = teams
        schedule[side+"_prior"] = teams.map(averages.margin)
        pace += (teams.map(averages.total) - prior.total.mean()).to_numpy() / 2
    schedule["pace"] = pace
    if schedule.isna().any().any():
        raise ValueError("Missing preseason features")
    return schedule


def freeze(source):
    games = review.prepare(source)
    law, calibration = review.bench.fit(games, 2026)
    params = review.fit_environment(games, 2026, law)
    schedule = fixture_features(games, source)
    forecasts = []
    for game, _, _, _, baseline, candidate in review.generator(params)(
        schedule, 2026, law, calibration, review.bench.DRAWS):
        if game.gameday < FIRST_DATE:
            continue
        row = dict(id=game.game_id, date=game.gameday)
        for method,(h,a) in (("control",baseline),("candidate",candidate)):
            counts = np.bincount(h+a)
            row[method] = dict(totalCounts=counts.tolist(), shutoutCount=int(np.sum((h==0)|(a==0))))
        forecasts.append(row)
    return dict(firstDate=FIRST_DATE, fitThrough=2025, sourceSha256=review.scores.sha(source),
                seed=review.bench.SEED, draws=review.bench.DRAWS, forecasts=forecasts)


def assess(frozen, outcomes):
    observed = outcomes.loc[outcomes.game_type.eq("REG") & outcomes.season.eq(2026)].set_index("game_id")
    if not observed.index.is_unique:
        raise ValueError("Duplicate 2026 outcome ID")
    rows, pending, size = [], [], frozen["draws"]
    for row in frozen["forecasts"]:
        key = row["id"]
        if key not in observed.index or observed.loc[key, ["home_score", "away_score"]].isna().any():
            pending.append(key)
            continue
        h, a = (float(observed.at[key,c]) for c in ("home_score","away_score"))
        if min(h,a) < 0 or not (h.is_integer() and a.is_integer()):
            raise ValueError(f"Invalid final scores for {key}")
        game = {"id":key}
        for method in ("control","candidate"):
            counts = np.asarray(row[method]["totalCounts"])
            if counts.sum()!=size or min(counts)<0:
                raise ValueError(f"Invalid forecast counts for {key}")
            grid = np.arange(max(len(counts),int(h+a)+1))
            cdf = np.cumsum(np.pad(counts,(0,len(grid)-len(counts))))/size
            p = row[method]["shutoutCount"]/size
            game[method] = [float(np.square(cdf-(grid>=h+a)).sum()),(p-float(min(h,a)==0))**2]
        rows.append(game)
    result = dict(status="pending" if pending else "complete", observed=len(rows), pending=pending)
    if rows and not pending:
        result["metrics"] = {method:dict(zip(("totalCrps","shutoutBrier"),
            np.mean([r[method] for r in rows],axis=0).tolist())) for method in ("control","candidate")}
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["freeze","score"])
    parser.add_argument("--source",type=Path,default=review.scores.RAW)
    parser.add_argument("--forecast",type=Path,default=HERE/"prospective-2026.json")
    args = parser.parse_args()
    if args.action=="freeze":
        with args.forecast.open("x") as file:
            json.dump(freeze(args.source),file,separators=(",",":"),allow_nan=False)
            file.write("\n")
    else:
        print(json.dumps(assess(json.loads(args.forecast.read_text()),pd.read_csv(args.source,low_memory=False)),
                         indent=2, allow_nan=False))

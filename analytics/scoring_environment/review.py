"""Paired, rolling-origin evaluation of the frozen preseason scoring candidate."""
import argparse
import json
from pathlib import Path
import sys

import numpy as np
import pandas as pd
from scipy.optimize import minimize
from scipy.special import expit, ndtr, ndtri

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import score_marginal as bench
import score_distribution as scores

WINDOWS = [(2013, 2015), (2016, 2017), (2018, 2022), (2023, 2025)]


def prepare(source):
    frame = pd.read_csv(source, low_memory=False)
    games = frame.loc[frame.game_type.eq("REG") & frame.season.between(1999, 2025)].dropna(
        subset=["home_score", "away_score"]).copy()
    for side in ("home", "away"):
        games[side + "_team"] = games[side + "_team"].replace(scores.ALIASES)
    games = scores.add_prior_context(games)
    teams = pd.concat([games[["season", side + "_team", "total"]].rename(
        columns={side + "_team": "team"}) for side in ("home", "away")])
    centered = teams.groupby(["season", "team"]).total.mean() - teams.groupby("season").total.mean()
    games["pace"] = sum(np.array([centered.get((year - 1, team), 0.)
        for year, team in zip(games.season, games[side + "_team"])]) / 2 for side in ("home", "away"))
    return games


def fit_environment(games, year, law):
    train = games.loc[games.season.between(2000, year - 1)]
    season_mean = train.groupby("season").total.transform("mean")
    x = train.pace - train.groupby("season").pace.transform("mean")
    y = train.total - season_mean
    coefficient = float(x @ y / (x @ x)) if x @ x else 0.
    residual = y - coefficient * x
    sigma = float(np.sqrt(residual.dot(residual) / (len(train) - train.season.nunique() - 1)))
    annual = train.groupby("season").total.agg(["mean", "count"])
    trailing = annual["mean"].rolling(3).mean().shift()
    errors = (annual["mean"] - trailing).dropna()
    noise = (1 / annual["count"] + (1 / annual["count"]).rolling(3).sum().shift() / 9)
    season_sd = np.sqrt(max(0., errors.var() - sigma**2 * noise.loc[errors.index].mean()))
    # Historical league levels in the hurdle predictors use the same preceding-three rule.
    means = train.season.map(trailing).to_numpy() + coefficient * train.pace.to_numpy()
    margins = scores.expected_margin(train, law)
    predictors = np.r_[(means + margins) / 2, (means - margins) / 2]
    observed = np.r_[train.home_score.eq(0), train.away_score.eq(0)]
    available = np.isfinite(predictors)
    center = predictors[available].mean()
    covariate = np.r_[(predictors[available] - center) / 10, 0.]
    response = np.r_[observed[available], .5]

    def objective(beta):
        linear = beta[0] + covariate * beta[1]
        residual_probability = expit(linear) - response
        return (np.sum(np.logaddexp(0, linear) - response * linear),
                np.array([residual_probability.sum(), residual_probability @ covariate]))

    result = minimize(objective, [-3., 0.], jac=True, method="BFGS", options={"gtol": 1e-6})
    if not result.success and max(abs(result.jac)) > 1e-5:
        raise ValueError(result.message)
    return dict(pace=coefficient, gameSd=sigma, seasonSd=float(season_sd),
                center=float(center), intercept=float(result.x[0]), slope=float(result.x[1]))


def side_score(latent, mean, sd, parameters):
    probability = expit(parameters["intercept"] + parameters["slope"] * (mean - parameters["center"]) / 10)
    u = ndtr((latent - mean) / sd)
    floor = ndtr((1.5 - mean) / sd)
    fraction = np.clip((u - probability) / (1 - probability), 0, 1)
    quantile = np.clip(floor + (1 - floor) * fraction, 1e-15, 1 - 1e-15)
    positive = np.maximum(2, np.floor(mean + sd * ndtri(quantile) + .5)).astype(int)
    return np.where(u < probability, 0, positive)


def generator(parameters):
    def draw(games, year, law, calibrations, draws):
        rng = np.random.default_rng(np.random.SeedSequence([bench.SEED, year]))
        league_rng = np.random.default_rng(np.random.SeedSequence([bench.SEED, year, 1]))
        league = league_rng.normal(0, parameters["seasonSd"], draws)
        teams = sorted(set(games.home_team) | set(games.away_team))
        team_index = {team: i for i, team in enumerate(teams)}
        shocks = rng.normal(0, law["seasonShockSd"], (len(teams), draws))
        rho, game_sd = law["rho"], parameters["gameSd"]
        total_var = game_sd ** 2 + parameters["seasonSd"] ** 2
        margin_var = law["marginSd"] ** 2 + 2 * law["seasonShockSd"] ** 2
        cov = rho * law["marginSd"] * game_sd
        home_sd, away_sd = [np.sqrt(total_var + margin_var + sign * 2 * cov) / 2 for sign in (1, -1)]
        for game, expected in zip(games.itertuples(), scores.expected_margin(games, law)):
            home, away = team_index[game.home_team], team_index[game.away_team]
            zm, zt, tie, winner = rng.random((4, draws))
            zm = ndtri(zm)
            innovation = rho * zm + np.sqrt(1-rho**2) * ndtri(zt)
            margin = expected + shocks[home] - shocks[away] + law["marginSd"] * zm
            baseline = scores.nfl_scores(np.maximum(6, law["meanTotal"] + law["totalSd"] * innovation),
                                         margin, tie, winner)
            mean = law["meanTotal"] + parameters["pace"] * game.pace
            total = mean + league + game_sd * innovation
            h = side_score((total + margin) / 2, (mean + expected) / 2, home_sd, parameters)
            a = side_score((total - margin) / 2, (mean - expected) / 2, away_sd, parameters)
            extra = (a == h) & (tie > .12)
            home_wins = winner < expit(margin / 8)
            yield game, home, away, expected, baseline, (h + 3*(extra & home_wins), a + 3*(extra & ~home_wins))
    return draw


def passed(item):
    return all(passed(v) for v in item.values()) if isinstance(item, dict) else bool(item)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=scores.RAW)
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("results.json"))
    args = parser.parse_args()
    games = prepare(args.source)
    windows = []
    for start, end in WINDOWS:
        results, fitted = [], {}
        for year in range(start, end + 1):
            law, _ = bench.fit(games, year)
            params = fit_environment(games, year, law)
            fitted[year] = params
            results.append(bench.assess(games, year, bench.DRAWS, generator(params)))
        summary = bench.summarize(results)
        windows.append(dict(years=[start,end], games=sum(len(r[0]["games"]) for r in results),
                            fitted=fitted, passed=passed(summary["criteria"]), **summary))
    report = dict(sourceSha256=scores.sha(args.source), seed=bench.SEED, draws=bench.DRAWS,
                  passesPrimaryScreen=all(w["passed"] for w in windows[:2]), windows=windows,
                  methodHashes={p.relative_to(scores.ROOT).as_posix(): scores.sha(p) for p in
                                (Path(__file__).resolve(), Path(__file__).with_name("PROTOCOL.md"),
                                 Path(bench.__file__), Path(scores.__file__))})
    args.out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()

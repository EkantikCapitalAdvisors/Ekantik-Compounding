#!/usr/bin/env python3
"""
Edge model for the Ekantik Compounding Strategy landing page.

Reads the options journal snapshot (data/options_trades_snapshot.json, a copy of
https://accelerator.ekantikcapital.com/data/options_trades.json) and reproduces
every computed figure quoted on index.html.

    python3 tools/edge_model.py            # prints the figures
    python3 tools/edge_model.py --json     # also writes data/edge_model.json

Method (also stated in the page disclosures):
  * 1R = premium paid at entry. R-multiple = realized P&L / premium.
  * Monte Carlo: 200,000 five-year paths per setting, 54 fills a year,
    outcomes drawn independently from the journal's realized R-multiples,
    a fixed fraction of current equity risked per trade, loss capped at 1R.
  * "Weaker edge" worlds keep the journal's win and loss sizes and lower
    only the win rate until expectancy hits the stated level.
  * Expression Gate: trading stops when trailing-100-fill expectancy
    (all fills until there are 100) is at or below zero, checked from fill 80.
  * "Losing half" means one thing everywhere: a 50% fall from the account's
    running peak. simulate() and gate() both count it that way.
  * Zero hits in N paths is reported as a count, not as a probability bound.
    It supports a one-sided 95% upper bound of about 3 / N (the rule of three).
"""
import json, math, re, sys, datetime as dt
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "data" / "options_trades_snapshot.json"
PATHS = 200_000
YEARS = 5
SEED = 20261215
GOAL = 0.36
CEILING = 0.02
LIVE_ACCOUNT = 50_000
MODEL_ACCOUNT = 10_000


def parse_date(raw):
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", raw or "")
    if m:
        return dt.date(int(m[1]), int(m[2]), int(m[3]))
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})", raw or "")
    if m:
        return dt.date(int(m[3]), int(m[1]), int(m[2]))
    return None


def load():
    trades = [t for t in json.loads(SNAPSHOT.read_text()) if t.get("outcome") != "Open"]
    return trades


def journal_stats(trades):
    pl = np.array([t.get("dollar_pl") or 0 for t in trades], float)
    risk = np.array([t.get("risk_dollars") or 0 for t in trades], float)
    R = pl / risk
    wins, losses = pl[pl > 0], pl[pl <= 0]
    dates = sorted(d for d in (parse_date(t.get("entry_time") or t.get("trade_date")) for t in trades) if d)
    span = (dates[-1] - dates[0]).days
    per_year = len(trades) / span * 365
    streak = best = 0
    for p in pl:
        streak = streak + 1 if p <= 0 else 0
        best = max(best, streak)
    cum = np.cumsum(pl); dd_usd = float(np.max(np.maximum.accumulate(np.maximum(cum, 0)) - cum))
    cumR = np.cumsum(R); dd_R = float(np.max(np.maximum.accumulate(np.maximum(cumR, 0)) - cumR))
    eq = np.cumprod(1 + CEILING * R); peak = np.maximum.accumulate(np.maximum(eq, 1.0))
    return {
        "fills": len(trades), "wins": int(len(wins)), "losses": int(len(losses)),
        "win_rate": len(wins) / len(trades),
        "profit_factor": float(wins.sum() / abs(losses.sum())),
        "net_usd": float(pl.sum()),
        "expectancy_R": float(R.mean()), "sd_R": float(R.std(ddof=1)), "sum_R": float(R.sum()),
        "avg_win_R": float(R[R > 0].mean()), "avg_loss_R": float(R[R <= 0].mean()),
        "worst_R": float(R.min()), "best_R": float(R.max()),
        "full_premium_losses": int((R <= -0.999).sum()),
        "max_loss_streak": best,
        "first": str(dates[0]), "last": str(dates[-1]), "span_days": span,
        "fills_per_year": per_year, "annual_R": float(R.mean() * per_year),
        "model_avg_risk_usd": float(risk.mean()), "model_max_risk_usd": float(risk.max()),
        "model_avg_risk_pct": float(risk.mean() / MODEL_ACCOUNT), "model_max_risk_pct": float(risk.max() / MODEL_ACCOUNT),
        "model_max_dd_usd": dd_usd, "model_max_dd_pct": dd_usd / MODEL_ACCOUNT, "max_dd_R": dd_R,
        "replay_at_ceiling_max_dd": float(np.max(1 - eq / peak)),
        "roulette_multiple": float(R.mean() / (2 / 38)),
        "losses_in_a_row_to_halve_at_ceiling": math.ceil(math.log(0.5) / math.log(1 - CEILING)),
    }, R


def win_rate_for(expectancy, R):
    aw, al = R[R > 0].mean(), R[R <= 0].mean()
    return (expectancy - al) / (aw - al)


def draw(rng, R, p, shape):
    """Outcomes with win probability p, sizes drawn from the journal's wins / losses."""
    w, l = R[R > 0], R[R <= 0]
    is_win = rng.random(shape) < p
    out = np.where(is_win, w[rng.integers(0, len(w), shape)], l[rng.integers(0, len(l), shape)])
    return out.astype(np.float32)


def simulate(rng, R, p, f, n_trades, paths=PATHS, chunk=50_000):
    cagr, mdd, y1 = [], [], []
    for start in range(0, paths, chunk):
        k = min(chunk, paths - start)
        r = draw(rng, R, p, (k, n_trades))
        eq = np.cumprod(1 + f * r, axis=1, dtype=np.float64)
        peak = np.maximum(np.maximum.accumulate(eq, axis=1), 1.0)
        mdd.append(np.max(1 - eq / peak, axis=1))
        cagr.append(eq[:, -1] ** (1 / YEARS) - 1)
        y1.append(eq[:, n_trades // YEARS - 1])
    cagr, mdd, y1 = map(np.concatenate, (cagr, mdd, y1))
    return {
        "median_cagr": float(np.median(cagr)), "p05_cagr": float(np.percentile(cagr, 5)),
        "p_meets_goal": float((cagr >= GOAL).mean()),
        "median_dd": float(np.median(mdd)), "dd_1_in_100": float(np.percentile(mdd, 99)),
        "deepest_dd": float(mdd.max()),
        "p_dd_25": float((mdd >= 0.25).mean()), "p_dd_50": float((mdd >= 0.50).mean()),
        "n_dd_50": int((mdd >= 0.50).sum()),
        "p_down_year_1": float((y1 < 1).mean()), "p_below_start_5y": float((cagr < 0).mean()),
        "median_end_multiple": float(np.median((1 + cagr) ** YEARS)),
    }


def gate(rng, R, p, f, n_trades, paths=PATHS, window=100, start_at=80, chunk=50_000):
    tripped, at_fill, mdd, end = [], [], [], []
    for s in range(0, paths, chunk):
        k = min(chunk, paths - s)
        r = draw(rng, R, p, (k, n_trades)).astype(np.float64)
        c = np.cumsum(r, axis=1)
        trail = c.copy()
        trail[:, window:] = c[:, window:] - c[:, :-window]
        fire = trail <= 0
        fire[:, : start_at - 1] = False
        hit = fire.any(axis=1)
        idx = np.where(hit, fire.argmax(axis=1), n_trades - 1)
        eq = np.cumprod(1 + f * r, axis=1)
        final = eq[np.arange(k), idx]
        # deepest peak-to-trough drawdown up to the stand-down: the same measure simulate() uses
        mask = np.arange(n_trades)[None, :] <= idx[:, None]
        peak = np.maximum(np.maximum.accumulate(eq, axis=1), 1.0)
        dd = np.where(mask, 1 - eq / peak, 0.0).max(axis=1)
        tripped.append(hit); at_fill.append(idx + 1); mdd.append(dd); end.append(final)
    tripped, at_fill, mdd, end = map(np.concatenate, (tripped, at_fill, mdd, end))
    t = tripped
    return {
        "p_trip": float(t.mean()),
        "median_fills_to_trip": float(np.median(at_fill[t])) if t.any() else None,
        "median_loss_at_trip": float(np.median(1 - end[t])) if t.any() else None,
        "p95_loss_at_trip": float(np.percentile(1 - end[t], 95)) if t.any() else None,
        "dd_1_in_100": float(np.percentile(mdd, 99)),
        "p_dd_50": float((mdd >= 0.50).mean()),
        "n_dd_50": int((mdd >= 0.50).sum()),
    }


def sharpe_range(rng, R, per_year, draws=100_000):
    s = R[rng.integers(0, len(R), (draws, len(R)))]
    sr = s.mean(axis=1) / s.std(axis=1, ddof=1) * math.sqrt(per_year)
    return {"point": float(R.mean() / R.std(ddof=1) * math.sqrt(per_year)),
            "p05": float(np.percentile(sr, 5)), "p25": float(np.percentile(sr, 25)),
            "p50": float(np.percentile(sr, 50)), "p95": float(np.percentile(sr, 95))}


def main():
    trades = load()
    stats, R = journal_stats(trades)
    rng = np.random.default_rng(SEED)
    per_year = round(stats["fills_per_year"])
    n = per_year * YEARS
    p_real = stats["win_rate"]
    e = stats["expectancy_R"]
    worlds = {
        "measured": p_real,
        "half": win_rate_for(e / 2, R),
        "zero": win_rate_for(0.0, R),
        "negative": win_rate_for(-0.10, R),
    }
    out = {"journal": stats, "fills_per_year_used": per_year, "trades_per_path": n,
           "paths": PATHS, "worlds_win_rate": {k: float(v) for k, v in worlds.items()}}

    out["sharpe"] = sharpe_range(rng, R, stats["fills_per_year"])

    grid = [0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.075, 0.10, 0.15, 0.20]
    out["dial"] = {w: {f"{f:g}": simulate(rng, R, worlds[w], f, n) for f in grid} for w in ("measured", "half", "zero")}
    out["negative_at_ceiling"] = simulate(rng, R, worlds["negative"], CEILING, n)

    # What the 36% goal needs.
    def med(p, f, paths=60_000):
        return simulate(rng, R, p, f, n, paths=paths)["median_cagr"]
    lo, hi = 0.002, CEILING
    for _ in range(18):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if med(p_real, mid) < GOAL else (lo, mid)
    out["risk_needed_for_goal_at_measured_edge"] = (lo + hi) / 2
    lo, hi = 0.0, e
    for _ in range(18):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if med(win_rate_for(mid, R), CEILING) < GOAL else (lo, mid)
    need = (lo + hi) / 2
    out["edge_needed_for_goal_at_ceiling_R"] = need
    out["edge_needed_share_of_measured"] = need / e
    out["win_rate_needed_at_ceiling"] = float(win_rate_for(need, R))

    out["gate"] = {w: gate(rng, R, worlds[w], CEILING, n) for w in ("measured", "half", "zero", "negative")}

    # Zero hits in PATHS trials: one-sided 95% upper bound on the true rate (rule of three).
    upper = 1 - 0.05 ** (1 / PATHS)
    out["zero_hit_upper_bound_95"] = {"rate": upper, "one_in": round(1 / upper)}

    out["goal_path_usd"] = [round(LIVE_ACCOUNT * (1 + GOAL) ** y) for y in range(0, 11)]
    out["doubling_years"] = math.log(2) / math.log(1 + GOAL)

    print(json.dumps(out, indent=1))
    if "--json" in sys.argv:
        (ROOT / "data" / "edge_model.json").write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()

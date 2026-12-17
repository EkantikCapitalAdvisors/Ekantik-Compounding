# Ekantik Compounding Strategy · landing page

Static landing page served at `compounding.ekantikcapital.com` (GitHub Pages, see `CNAME`).

It adapts the "Quiet Power of an Edge" founding-member briefing to the options strategy:
a 36% a year compounding goal, a 2% ceiling on risk per trade, an edge measured on the
$10,000 model portfolio and demonstrated on a live $50,000 account.

## Files

| Path | What it is |
|---|---|
| `index.html` | The page. All copy, inline SVG charts, disclosures. |
| `css/style.css` | Styles. Navy, gold, ivory. Cormorant Garamond + DM Sans. |
| `js/main.js` | Scroll reveals, the risk dial, the live record strip, the compounding ladder. No libraries. |
| `tools/edge_model.py` | Reproduces every computed figure quoted on the page. |
| `data/options_trades_snapshot.json` | The journal snapshot the figures were computed from (38 closed fills, through Dec 15, 2026). |
| `data/edge_model.json` | Output of the model run. The audit trail for the page's numbers. |

## Where the numbers come from

Source: the public options journal behind
<https://accelerator.ekantikcapital.com/options-dashboard.html>
(`/data/options_trades.json`).

- **Record figures** (38 fills, 68.4% winners, 3.46 profit factor, +0.51R) are read straight from the journal.
- **Risk figures** are Monte Carlo: 200,000 five-year paths per setting, 54 fills a year,
  outcomes drawn from the journal's realized R-multiples, a fixed fraction of equity risked
  per trade, losses capped at the premium paid.
- **The compounding ladder** is arithmetic, set by the visitor, with the edge held constant.
  Risk per trade is held in dollars until the account has banked the profit buffer, then it
  is raised in proportion to the account. The visitor sets risk per trade, the buffer and the
  time frame. Time to reach the buffer is an output: buffer / (pace x risk per trade), so a
  larger buffer always compounds more slowly. Constants sit in `LD` in `js/main.js`: the
  $50,000 start, 1x = ten trades of risk, and the record's pace (+0.514R x 54.2 fills = about
  27.8R a year). The edge can be set weaker than the record, never stronger.
- **Try the edge** links to the Discord alerts and shows the most recently closed alert from
  the journal, win or loss. It is read live in the browser, with the dated snapshot as fallback.
- **The hero strip** fetches the live journal in the browser and falls back to the dated
  snapshot if it cannot be reached. Everything else on the page is the dated snapshot.

## Refreshing the numbers

```bash
curl -sS -o data/options_trades_snapshot.json https://accelerator.ekantikcapital.com/data/options_trades.json
```

```bash
python3 tools/edge_model.py --json
```

The run takes a few minutes and needs `numpy`. Then update the figures in `index.html`
and the `DIAL` table in `js/main.js` from `data/edge_model.json`. The page states its
snapshot date, so change that too.

## Compliance notes

- 36% is written as a goal throughout, never as a result or a promise.
- Model-portfolio results are labeled as a model and are never presented as results of the live account.
- Every simulated or illustrative figure is labeled, and the method is in the page disclosures.
- No outside capital is managed. The page says so.

Have counsel review any change to performance language before it ships.

# Confidence Calibrator

**Split the flock.** → https://amogh-code.github.io/confidence-calibrator/

![A flock split between Canada and Kenya on an ikat cloth](docs/pictures/fork.jpg)

You have 1,000 birds and ten forks. Each fork is a real question with two roads. Send more birds down the road you believe. The right road doubles them. The wrong road loses them.

A flock split `p` to the right road becomes `2p` times as big. So the split that grows fastest, over many forks, is your honest chance of being right. That is the whole idea, and the rest is seven rooms of it:

| Room | What it teaches |
| --- | --- |
| How many birds? | Confidence with no facts involved |
| The best split | The Kelly bet, and why overconfidence costs more than doubt |
| One in a hundred | Base rates |
| Guess or leave it blank? | NEET, JEE Main, CAT and UPSC marking |
| The missing flights | The Challenger launch data, with and without the flights that went well |
| The lost plane | Bayesian search, after Air France 447 |
| The long way home | Your own calibration curve |

Everything runs in the page. Nothing you do is sent anywhere.

## Does it work?

The short version, with charts you can move: [How it's made](https://amogh-code.github.io/confidence-calibrator/made.html), and [what it can't do](https://amogh-code.github.io/confidence-calibrator/about.html#sure).

`npm run validate` replays 181 real people (young adults in France, general knowledge, from the open Confidence Database) and writes [`docs/data/validation.json`](docs/data/validation.json). They rated themselves from 0 (a guess) to 100. With two options a guess is right half the time, so that scale is read here as 50% to 100%.

| They said | They were right |
| --- | --- |
| 100% | 92% |
| 90 to 99% | 81% |
| 80 to 89% | 71% |
| 70 to 79% | 62% |
| 60 to 69% | 58% |
| 50 to 59% | 53% |

The engine learned from 20 answers and predicted the next 20, for people it had never seen (log loss, lower is better):

| Method | Log loss |
| --- | --- |
| The person's own confidence | 0.583 |
| Binning | 0.581 |
| One curve for everybody | 0.534 |
| This engine | 0.531 |

Read that honestly: it clearly beats stated confidence, but nearly all of the gain comes from knowing how people behave in general. Twenty answers teach it only a little about you. Its 80% band held the truth 88.5% of the time in 1,000 simulated checks, so it is slightly too careful.

Whether playing makes people better calibrated afterwards has not been tested.

## Run it

```sh
npm install
npm run dev        # http://localhost:4173
npm test           # 17 checks
npm run check      # types
npm run validate   # the tables above, and the charts on the made page
npm run build      # writes docs/
node tools/pictures.mjs    # retakes every picture on the site from the real game (needs Playwright)
node test/pages.mjs        # visits every page at six screen sizes and tries every control (needs Playwright)
```

Node 22 or newer. The page itself uses no libraries.

## Inside

- `src/engine` is the maths: the curve, the flock, exams, base rates, O-rings and the search.
- `src/bank` is the questions: 1,145 things in 24 tables, and the rule for which pairs are fair.
- `src/app` is the cloth, the birds and the rooms. `play.html` is the game. Around it are four pages: `index.html` (home), `product.html`, `about.html` and `made.html`. `how.html` only forwards old links.
- `tools/bank` is how the facts were gathered and reviewed. It reads a local DuckDB copy of Wikidata claims that is too big to include, so treat it as a record, not a one-command rebuild.

## Credits

- Facts: [Wikidata](https://www.wikidata.org) (CC0), [World Bank](https://data.worldbank.org) population through [datasets/population](https://github.com/datasets/population) (CC BY 4.0), [Natural Earth](https://www.naturalearthdata.com) (public domain).
- People: Mazancieux, Fleming, Souchay and Moulin 2020, through the [Confidence Database](https://doi.org/10.1038/s41562-019-0813-1).
- Shuttle data: Dalal, Fowlkes and Hoadley 1989.
- Type: [Anek Latin](https://github.com/EkType/Anek) by Ek Type (SIL Open Font License).

Code is under the MIT License. Built by [Amogh Sai Krishnan](https://amogh-code.github.io/).

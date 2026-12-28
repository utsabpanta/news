# Still Developing

A news page that shows what changed in a story since you last looked. Each story is a timeline of headlines, with a line that marks where you stopped.

It has no accounts, no ads and no AI. Headlines link to the outlet that wrote them.

## How it works

1. Through the day, a GitHub Actions job reads the public feeds listed in `config/outlets.json`.
2. `src/group.js` sorts headlines into stories by the uncommon words, word pairs and names they share. Local news from two US states stays apart unless it's the same report. The same agency report in two outlets counts as one line, not two.
3. `src/change.js` compares each headline with earlier ones, so a reworded headline or a death toll that grew shows as a change.
4. `src/build.js` writes a static page, and GitHub Pages serves it.

The page opens on one story, with its earlier headlines, a line where you stopped, and what's new. Other stories with something new come next, then the ones that haven't changed. Yellow marks only what you haven't seen.

There are two views, all news and tech. A story counts as tech when a tech outlet or a tech feed has it.

What you last looked at is kept in your own browser and never sent anywhere.

The gathered headlines live on the `data` branch as one commit that is replaced at each update, so the repo stays small. Stories older than 14 days are dropped.

## Which outlets are in it

An outlet has to pass two tests. `config/outlets.json` records both for each one.

1. **Its own rules allow this.** Its published terms or feed page let a noncommercial site show its headlines with a link. `rule` has that in one line and `source` has the page.
2. **It has a good record on accuracy.** Media Bias/Fact Check rates its factual reporting Mostly Factual or better. Where Ad Fontes Media scores it, the reliability score is above 36. `rated` has both. The bar looks at accuracy, not at political lean, and it's the same for everyone. A test fails if an outlet below it is added.

Posts that an outlet labels as opinion, commentary or sponsored are left out. `skip` and `only` do the same for an outlet's own sections.

**What this can't promise:** nobody checks the facts of each headline. A good outlet can still get something wrong, and opinion without a label can get in. To pull a headline, add its link to `config/removed.json`.

The page shows headlines, times and links, never article text or photos.

If you run an outlet listed here and want to be left out, open an issue.

## Run it

You need Node 22 or later. There is nothing to install.

```sh
npm test          # checks, no network needed
npm run gather    # read the feeds into data/
npm run build     # write the page to _site/
npm run report    # print the news supply check
```

Then serve `_site/` with any static server.

## Putting it online

The job always gathers. It publishes only when `live` is `true` in `config/site.json`, and the repo's Pages source is set to GitHub Actions.

The goal is an update about once an hour. GitHub starts scheduled jobs late and skips many of them: with one start time an hour, it ran 4 times in the first 25 hours. So the job asks for four start times an hour, and `src/due.js` lets one through only when the last update is 45 minutes old. The outlets' feeds are still read about once an hour at most.

GitHub also turns scheduled jobs off after 60 days without activity in a public repo. If the page looks old, open the Actions tab and turn the job back on.

## Is there enough news?

Before going live, a week of news has to pass four checks, written to `report.md` on the `data` branch:

- 10 or more stories move on a typical day, each covered by two or more newsrooms
- one or more of them is a tech story
- no gap between updates is longer than 6 hours
- at least 8 in 10 grouped pairs, checked by hand, are the same story

## How well does grouping work?

It's checked on two sets of real headlines, sorted into events by hand and added an hour at a time, as in real use.

| Set | Pairs that are right | Pairs it finds |
| --- | --- | --- |
| `headlines.tsv`: 135 headlines, mostly national news and tech | all | 56% |
| `first-run.tsv`: about 600 headlines from the first real run | 83% | 56% |

The rules lean toward keeping things apart, because a wrong story is worse than a split one. They were tuned on the same headlines, so expect a lower score on new ones. That's what the hand check is for.

When the rules change, raise `VERSION` in `src/group.js`, and the next run sorts the saved headlines again.

## Fonts

Source Serif 4 and Hanken Grotesk, both under the SIL Open Font License. The license files are in `site/licenses`.

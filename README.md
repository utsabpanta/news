# Still Developing

A news page that shows what changed in a story since you last looked. Each story is a timeline of headlines, with a line that marks where you stopped.

It has no accounts, no ads and no AI. Headlines link to the outlet that wrote them.

## How it works

1. Once an hour, a GitHub Actions job reads the public feeds listed in `config/outlets.json`.
2. `src/group.js` sorts headlines into stories by the uncommon words and word pairs they share. The same agency report in two outlets counts as one line, not two.
3. `src/change.js` compares each headline with earlier ones, so a reworded headline or a new count shows as a change.
4. `src/build.js` writes a static page, and GitHub Pages serves it.

What you last looked at is kept in your own browser and never sent anywhere.

The gathered headlines live on the `data` branch as one commit that is replaced every hour, so the repo stays small. Stories older than 14 days are dropped.

## Which outlets are in it

Only outlets whose own published terms or feed page allow this kind of use. Each entry in `config/outlets.json` has the rule in one line and the page it came from. The page shows headlines, times and links, never article text or photos.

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

The hourly job always gathers. It publishes only when `live` is `true` in `config/site.json`, and the repo's Pages source is set to GitHub Actions.

GitHub can start scheduled jobs late, and it turns them off after 60 days without activity in a public repo. If the page looks old, open the Actions tab and turn the job back on.

## Is there enough news?

Before going live, a week of news has to pass three checks, written to `report.md` on the `data` branch:

- 10 or more stories move on a typical day, each covered by two or more newsrooms
- no gap between updates is longer than 6 hours
- at least 8 in 10 grouped pairs, checked by hand, are the same story

## How well does grouping work?

`test/fixtures/headlines.tsv` holds 87 real headlines sorted by hand. On those, grouping finds 80% of the matching pairs and makes no wrong ones. The rules were tuned on the same headlines, so expect a lower score on new ones. That's what the hand check is for.

## Fonts

Newsreader and Hanken Grotesk, both under the SIL Open Font License. The license files are in `site/licenses`.

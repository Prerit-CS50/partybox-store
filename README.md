# Clan HQ

Monitoring for the Avengers clans: who's active, who still has to attack, CWL bonus picks, raids, clan games, ranked sign-ups, and who needs a word.
Cloudflare Pages + a D1 database + the official Clash API (through RoyaleAPI's proxy, same key as Builder Board).

**Live:** https://partybox-e35.pages.dev, hosted for now in the `partybox-store` repo.

## Screens
- **Live:** for each clan, the war or CWL round with who still has attacks, the raid weekend with who hasn't finished, and clan games with who's under target. Copy buttons give you the name lists for Discord.
- **Roster:** every member, viewed through lenses (Overview, Activity, War, Donations, Raids, Games, Heroes, Ranked).
  - Filters for Town Hall, role, war opt-in, league and status (needs a word, watch, new, idle, strikes, left).
  - Search also finds people who left.
  - Download the roster as a CSV.
- **War:** the war log, a CWL grid per season (stars for each round, for bonus picks), and player stats (3★ rate against the same Town Hall or higher, missed hits, hitting up or down).
- **Review:** players who need a word (by your rules), players to keep an eye on, new members, players ready for Elder, and strikes and notes from any leader.
- **Player:** heroes against the max for their Town Hall, war hits, raids, clan games, the activity grid, league and sign-up status, notes and strikes, history, and an "open in game" button.

## Setup (one time)
1. **Database:** in Cloudflare, go to **Storage & Databases → D1 SQL Database → Create**. Name it `clan-hq`.
2. **Folder:** open **Workers & Pages → partybox → Settings → Build** and set **Build output directory** to `public`.
3. **Binding:** go to **Settings → Bindings → Add → D1 database**. Variable name `DB`, database `clan-hq`.
4. **Secrets:** go to **Settings → Variables and Secrets**. Add each of these as a **Secret**:
   - `COC_API_KEY`: the same key as Builder Board
   - `SIGNUP_CODE`: an invite code for leaders. You need this, because the site is public.
   - `ADMIN_KEY`: a long private key, used for password resets at `/admin.html`
5. **Redeploy:** go to **Deployments → latest → Retry deployment**.
6. **First data:** open the site, sign up with your invite code, and tap **Collect now** (or the refresh button).

The tables create themselves, so there's nothing to paste.

GitHub collects data every 15 minutes using `.github/workflows/collect.yml`. Public repos get these minutes free. If the site moves to another address, change it in that file.

## Good to know
- **History** starts when collecting starts. The Clash API can't fill in anything from before.
- **Last seen** is worked out from changes in donations, attacks, war hits, raids and achievements, because the API has no real last-online time.
- **Clan games** points come from the "Games Champion" achievement (its value now, minus its value just before the games started).
- **Ranked sign-up** warnings follow Supercell's rule: after 4 weeks without signing up, a player drops a league.
- **War details** need each clan's war log set to public.
- **Rules** for the Review screen are under **Review → Edit**, and every leader shares them.

## Changing the code
The source lives in `src/` (`src/js/*.js`, `app.css`, `core.css`, `host.js`). After editing, run `python3 build.py`, which rebuilds `public/index.html`. Then commit and push. The server code is in `functions/api/[[path]].js` and `lib/collect.js`.

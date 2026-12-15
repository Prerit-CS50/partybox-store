# Clan HQ: setup

Monitoring and reports for the Avengers clans: members, joins and leaves, activity, war and CWL performance, raid weekends and monthly reports.
It runs like Builder Board: GitHub + Cloudflare Pages + a D1 database, with username and password login.

## Step 1: Put it on GitHub
1. On **github.com**, click **+** → **New repository**. Name it `clan-hq`, choose **Private**, and don't add a README. Click **Create repository**.
2. Unzip `clan-hq.zip` somewhere on your computer, open a terminal in that folder, and run:
   ```
   git init
   git add .
   git commit -m "Clan HQ"
   git branch -M main
   git remote add origin https://github.com/Prerit-CS50/clan-hq.git
   git push -u origin main
   ```

## Step 2: Create the database
1. In Cloudflare, open **Storage & Databases → D1 SQL Database** → **Create**.
2. Name it `clan-hq` → **Create**.
   - The tables create themselves the first time the app runs, so there's nothing to paste.

## Step 3: Create the website
1. **Workers & Pages** → **Create** → **Pages** tab → **Connect to Git**.
2. Pick `clan-hq` → **Begin setup**.
3. Use these settings:
   - **Framework preset:** None
   - **Build command:** leave empty
   - **Build output directory:** `public`
4. Click **Save and Deploy**.

## Step 4: Connect the database and add your secrets
In the new Pages project, open **Settings**.
1. **Bindings** → **Add** → **D1 database**. Variable name: `DB`. Database: `clan-hq`. Save.
2. **Variables and Secrets** → **Add**. Make each one a **Secret**:
   - `COC_API_KEY`: the same Clash API key Builder Board uses.
   - `SIGNUP_CODE`: an invite code you make up, for the other leaders.
   - `ADMIN_KEY`: a long private key for resetting passwords at `/admin.html`.
3. **Deployments** → latest → **Retry deployment**.

## Step 5: Sign up and start collecting
1. Open `partybox-e35.pages.dev`. Tap **Sign up** and use your invite code.
2. Tap the refresh button at the top. This collects the first data.
   - Avengers, Mini Avengers and Camp Avengers are already set up. To add Avengers 2 for CWL, open the settings circle, then **Clans → Add**.
3. From then on, GitHub collects data every 30 minutes by itself, using `.github/workflows/collect.yml`.
   - If Cloudflare gave your site a different address than `partybox-e35.pages.dev`, change it in that file.

Send the other leaders the link and the invite code. Everyone sees the same data.

## Good to know
- History starts on the day you set this up. The Clash API can't fill in anything from before then.
- "Last seen" is worked out from changes in donations, attacks, war hits, raids and achievements. The API has no real last-online time.
- War details need each clan's war log set to **public**.
- Turning a clan off in Settings pauses it. Removing a clan keeps its history.

## Updating later
Edit the files in your local folder, then run `git add .`, `git commit -m "…"` and `git push`. Cloudflare redeploys by itself.
If you change anything in `src/`, run `python3 build.py` first. It rebuilds `public/index.html`.

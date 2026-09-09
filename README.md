# RoadPace

RoadPace is a lean paid-by-the-mile trucking scoreboard for daily miles, gross pay, and weekly pace.

Built for the first V1 goal: open it on your phone, tap **Start**, drive, tap **End**, and see miles, mental pay, daily target progress, and weekly projection.

## V1 features

- GPS start, pause, resume, and end trip
- Daily mile target default: 582 miles
- Pay default: $0.80 per mile
- Weekly goal default: 3,750 miles / $3,000 gross
- Manual mileage backup entry
- Compact trip history saved immediately in browser local storage
- Driving-grade GPS filtering for weak fixes, walking, drift, stale points, and impossible jumps
- Visible on-device save confirmation and storage-failure warnings
- Today, week, month, year totals
- Projected week, month, and year gross
- Export JSON backup
- PWA manifest for installable app behavior

## Important GPS note

This is a web app. It uses the browser Geolocation API while the app is open. For more reliable tracking, keep the phone mounted, allow precise location, and avoid locking the phone during live trips. Completed records are saved on that device/browser; they do not sync to a different phone or browser. Use **Export JSON** for backups. A native iPhone/Android app is the later upgrade for true background GPS.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Deploy to Vercel

1. Push this repo to GitHub.
2. Import the repo into Vercel.
3. Deploy with the default Next.js settings.

## Create the GitHub repo from your laptop

If you have the GitHub CLI installed and authenticated:

```bash
gh repo create roadpace --private --source=. --remote=origin --push
```

Or use public:

```bash
gh repo create roadpace --public --source=. --remote=origin --push
```

If you already created the repo in GitHub manually:

```bash
git init
git add .
git commit -m "Initial RoadPace build"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/roadpace.git
git push -u origin main
```

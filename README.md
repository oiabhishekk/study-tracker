# Study Hub — Daily Progress Tracker

A unified static dashboard connecting **Reasoning Spl 45** and **Maths Special VOD 8.0** with completion tracking, auto-resume from last played timestamp, daily watch time analytics, and cross-device sync.

## Structure
- `index.html` — Root dashboard (daily goal, streak, 7-day chart, 28-day heatmap, checklist, backup & cloud sync)
- `maths/Reasoning.html` — Reasoning study hub
- `maths/Maths.html` — Maths study hub (ad-free)

## Syncing Progress Between Phone & PC (Private GitHub Gist)
1. Create a GitHub **Personal Access Token (classic)** with only the `gist` scope enabled.
2. Open the dashboard → **Cloud Sync**.
3. Paste your token and click **Sync Now (Smart Merge)** to create a private Gist and get its **Gist ID**.
4. Enter the same **Token + Gist ID** on your other device and click **Sync Now**.

> Your token is stored only in your browser's `localStorage` and never committed to this repository.
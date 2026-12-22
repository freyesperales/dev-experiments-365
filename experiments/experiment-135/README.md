# Preaviso

On 15 January 2027 Shopify uninstalls, from every store, the App Store apps that do not protect their keys. List your apps: see which ones stop working, when, and what to save before.

En español: Shopify desinstalará el 15 de enero de 2027 las apps que no protegen las llaves de tu tienda, y otras dejan de funcionar en marzo y abril. Preaviso te dice cuáles de las tuyas se cortan, en qué fecha y qué guardar antes.
También escribe el mensaje para el desarrollador de cada app y guarda las fechas en tu calendario. Funciona en tu navegador, sin cuenta y sin conectarse a tu tienda.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-135/ (add `?lang=es` for Spanish)

## Sample run

`node preaviso.js --demo` checks an invented store with five apps:

```
Preaviso 1.0.0 · 22 December 2026

>> Apps that stop working: 3 of 5
   Start with the first one below. Write to its developer before you uninstall anything.

Dates
  2027-01-15  Example Reviews: uninstalled by Shopify (24 days left)
  2027-03-01  Example Reviews: its script stops loading in your store (69 days left)
  2027-04-01  Example Loyalty: loses access to your store data (100 days left)

[STOPS] Example Reviews (Shopify App Store, essential)
  - STOPS: Shopify will uninstall it from your store — 15 January 2027 · 24 days left
    It does not limit where its keys to your store can be used from (IP restriction). Shopify cuts its access and uninstalls it from every store unless the developer turns that on by 14 January 2027, 11:59 PM ET.
    Do: Ask the developer for a date in writing. Meanwhile, save what lives inside the app (reviews, points, subscriptions, form entries, settings) and test a replacement. Do not uninstall it to "try again": new installs are blocked, so you could not put it back.
...
```

Exit code 1: something stops. Add `--messages` to print the questions to send to each developer.

## Install and run

No install. Use the live demo, or Node 18 or newer and one file:

```
node preaviso.js --template > apps.csv          # empty list with the column names
node preaviso.js apps.csv                       # the report
node preaviso.js apps.csv --lang es --messages  # in Spanish, with the message for each developer
node preaviso.js apps.csv --ics dates.ics       # calendar file, alarm 7 days before each date
node preaviso.js apps.csv --json                # everything as JSON
```

`type` is `store` (Shopify App Store), `agency` (someone built it for you and owns it) or `own` (created by your store). Leave a yes/no column empty if you do not know. Dates are `YYYY-MM-DD`. Spanish headers and values work too. Exit codes: 0 nothing to do, 1 something stops or needs checking, 2 usage or input error.

## Who it is for

The owner of a small Shopify store, or the person who runs it, who has ten or fifteen apps installed and sees a removal notice in the admin. Also the freelancer or agency that built a custom app for a client.

## What it does

| Date | What happens | Which apps |
|---|---|---|
| 1 January 2027 | The app needs an IP allowlist, or its owner cannot install any app in client stores | Custom apps an agency owns |
| 1 January 2027 | Leaves the App Store, no new installs | App Store apps with access tokens that never expire |
| 15 January 2027 | Loses access and is **uninstalled from every store** | App Store apps without an IP allowlist |
| 1 March 2027 | Script tags stop loading: what the app shows in your store disappears | Any app that still uses them |
| 1 April 2027 | Shopify rejects its requests | App Store apps with access tokens that never expire |
| After 180 idle days | API access is paused | Custom apps your store created |

- **Applies each rule only to the apps it covers.** An app your store created is exempt from the IP rule. For an agency's app Shopify has announced a consequence for the agency, not an uninstall, and the tool says so.
- **Says what to do before the date**: save what lives inside the app, and do not uninstall a delisted app to "try again", because new installs are blocked. After an uninstall, Shopify tells the developer to delete your data 48 hours later, and its terms allow 30 days at most.
- **Writes the message** to each developer with only the questions that apply to that app.
- **Points at old keys that matter**: a key that never expires, with no IP restriction and with permission over customers, payments or your storefront.
- **Treats "I don't know" as a question**, never as a verdict.

## Why it exists

- Shopify announced the uninstall on 11 December 2026 and started notifying merchants on the 15th ([Shopify changelog](https://shopify.dev/changelog/posts/public-apps-without-an-ip-allowlist-will-be-uninstalled)).
- The dates are in developer documentation, written for whoever builds the app ([security deadlines](https://shopify.dev/docs/apps/build/security#upcoming-security-deadlines)). Merchants only see the notice.
- They have already changed: guides written in November still say that apps without an IP allowlist keep working until April ([example](https://www.webguru.pk/en/blogs/shopify-app-ip-allowlist)), which the December announcement replaced.

Since November, Settings > Apps shows whether each app restricts access by IP and whether its tokens expire ([Shopify changelog](https://changelog.shopify.com/posts/review-app-access-and-security-information-in-shopify-admin)). That is where the answers come from. Sources and discarded candidates are in [RESEARCH.md](RESEARCH.md).

## Limitations

- It works from **your answers**. It does not connect to your store, and no official export of the app list was found, so you type it in.
- It knows the dates Shopify had published by **22 December 2026**. Shopify can move them. If your admin says something else, your admin is right.
- The exact labels in Settings > Apps were not seen from a real store. The page describes what to look for, not the literal wording.
- Shopify does not define "activity" for the 180-day pause. The 150-day early warning and the list of delicate permissions are this tool's choices.
- It does not find script tags. Paste your page source into [Trastienda](../experiment-108/), which lists them.
- Apps that have not declared their network access also leave the App Store on 1 January 2027. A merchant cannot see that in advance, so it is a question in the message, not a finding.
- "Announced an incident" is matched by app name only (one entry: Yotpo). It is not a list of every incident.
- All sample data is invented.

## Tests

`npm test`: 21 tests on each rule and who it applies to, the day before and the day of each deadline, contradictory and missing answers, impossible dates, CSV in English and Spanish, spreadsheet formula protection, the calendar file, both languages before and after every date, and the CLI exit codes.

---

Daily Security Lab · Experiment 135 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)

# Timbre 1.1

**Is your n8n one of the versions with published security holes, which ones can be used without an account, and which version should you install so that you do not land on n8n 3 by accident?**

En español: escribe tu versión de n8n y mira qué fallos publicados tiene, cuáles se pueden usar sin tener cuenta, cuáles están en los nodos que usas y a qué versión pasar.
También revisa quién puede iniciar cada flujo y qué nodos dejan de funcionar en n8n 3. Todo ocurre en tu navegador.

**[Live demo](https://freyesperales.github.io/dev-experiments-365/experiments/experiment-139/)** · [en español](https://freyesperales.github.io/dev-experiments-365/experiments/experiment-139/?lang=es) · maintenance of [Timbre 1.0](../experiment-117/)

## Sample run

```
$ node timbre.js --n8n-version 2.49.9
Update n8n before anything else.

Your n8n version: 2.49.9

[FIX] n8n 2.49.9 has 13 published security flaws that are already fixed
  0 critical, 8 high, 5 medium or low, out of all the advisories published for n8n up to 2026-12-27.
  What to do: Update to 2.50.19 or later, inside your own line (2.x). First make a backup of the
  database and the encryption key. With Docker, write the number in the image name, n8nio/n8n:2.50.19;
  with npm, n8n@2.50.19. Avoid the Docker tags "latest" and "stable": since 1 December 2026 they
  install n8n 3, and from there you can only go back by restoring a backup.

[FIX] 2 of them can be used without an account on your n8n
    - [medium] Padding Oracle in the OAuth Credential Callback Exposes Data Encrypted With the Instance Key — CVE-2026-154448
    - [medium] Script Execution in the n8n Assistant Browser Tools — GHSA-892g-7hjg-m9qv
  ...
```

(Shortened and wrapped to fit.)

## What was wrong in 1.0

Timbre 1.0 compared your version with nine critical advisories. For 2.49.9 it answered that everything was fine, and 2.49.9 was even the example in the version box. n8n has published 261 advisories, and its bulletins of 10 and 23 December 2026 fixed holes that 2.49.9 still has. A short list that says "not affected" is worse than no list.

## What is new

- **Every advisory published for n8n**: 266 on 27 December 2026, 261 from n8n itself and five that are only in the GitHub Advisory Database.
- **Sorted by what matters to you**: attacked in the real world, usable without an account, in nodes your workflow uses, and the rest.
- **Where to go**: the nearest version *in your own line* that closes them. Moving from 2.x to 3.x cannot be undone, so Timbre never suggests it as a quick fix.
- **1.x, honestly**: support ends on 31 January 2027. 83 advisories list no 1.x fix and do not say whether 1.x has the flaw. They are counted apart, not as holes.
- **Before n8n 3**: the nodes of your workflow that n8n 3 removed (Cron, Function, old OpenAI, AI Agent version 1 and more) and what n8n recommends instead.
- **The version alone is enough.** No workflow needed. `latest`, `stable` or `2.50` are answered with how to find the full number.
- **It says when it is old.** After 14 days the result warns that newer advisories probably exist.

Everything from 1.0 is still here: open webhooks, forms, chats and MCP servers, what a stranger reaches from each, keys in plain text, and the clean copy to share.

## Use it

Open the demo, or with Node 18 or newer, no install:

```
node timbre.js --n8n-version 2.49.9 --lang es
node timbre.js my-workflow.json --n8n-version 2.49.9
node build-advisories.js        # refresh the list from GitHub (no account)
```

Exit codes: 0 nothing to fix, 1 something to fix, 2 the input could not be read. `--json` for scripts.

**Who it is for:** a small business that runs its own n8n, and the person who looks after it. On n8n Cloud, n8n applies the patches itself.

## Why it exists

- n8n publishes a security bulletin about every two weeks. The one of [23 December 2026](https://community.n8n.io/t/security-update-23-december-2026/339735) has five high-severity flaws and names four patched versions, one per line.
- Since [n8n 3 became the default](https://blog.n8n.io/n8n-v3-is-here/), the Docker tags `latest` and `stable` move you to a version you cannot leave without a backup.
- The [removed nodes](https://docs.n8n.io/changelog/v30-breaking-changes) make active workflows stop starting.

More in [RESEARCH.md](RESEARCH.md).

## Limitations

- The list is a snapshot of 27 December 2026. The page has no network access on purpose, so it cannot refresh itself.
- It compares numbers. It does not connect to your n8n or prove that a flaw can be used in your case; your settings may already block it.
- "Without an account" means the advisory's CVSS vector has no privileges required (PR:N). Some of those also need a click from someone, or a workflow that puts outside data in a certain field.
- n8n's own advisories write "< 1.123.112" and "< 2.50.19" side by side. Timbre reads each fix as closing its own line. For 152 advisories the ranges come from GitHub's reviewed entries instead.
- Which node a flaw belongs to comes from the text or title of the advisory. About half name no node and are treated as general.
- Advisory titles are in English, as n8n publishes them.
- The Migration Report inside n8n checks more than Timbre does before version 3. Use it.
- One entry (CVE-2026-159204) was added by hand, because it was not yet in either list.
- A clean result is not a security audit. For a running instance, also use `n8n audit`.

## Tests

`npm test`: 39 tests with invented workflows. One checks the list against n8n's own bulletin: the patched versions come out clean and the ones just before do not.

---
Daily Security Lab · Experiment 139 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)

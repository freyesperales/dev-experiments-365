# Mirilla

Which of your browser extensions can read your AI chats, your mail and your bank?

En español: abre el archivo de ajustes de Chrome, Edge o Brave y mira qué extensiones pueden leer tus chats de IA, tu correo y los sitios que tú indiques. Te dice cuáles aparecen en informes de seguridad publicados, cuáles conviene limitar a un clic y cómo hacerlo.
Gratis, sin cuenta, sin instalar otra extensión y sin enviar nada.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-143/ (add `?lang=es` for Spanish)

## Sample run

`node mirilla.js --demo office` reads invented settings (shortened; the reported ID is real):

```
>> Remove at least one extension today
   Its ID appears in a published report. The steps are below, in order.
   3 of 5 active extensions can read your AI chats at any time.

[REMOVE] Chat GPT for Chrome with GPT-5, Claude Sonnet & DeepSeek AI 2.4.0
  AI chats: Yes | Mail and documents: Yes | WhatsApp Web: Yes | Your sites: Yes
  - Reported for copying AI chats. OX Security (30 December 2025) and Microsoft (5 March 2026) described it sending ChatGPT and DeepSeek conversations and the addresses visited to outside servers.

[LIMIT] Example AI Writer 2.4.0
  AI chats: Yes | Mail and documents: Yes | WhatsApp Web: Yes | Your sites: Yes
  - An AI extension that reads every page, all the time.
    > In Details, change site access to "On select" ("On click" in other versions).

[CHECK] Example Coupon Finder 2.4.0 (switched off)
  - Switched off: an update asks for more access. The browser stopped it until someone accepts the new permissions.
```

## Install and run

Open the demo, or with Node 18+ and no install:

```
node mirilla.js --here                                  # every Chrome, Edge and Brave profile on this computer
node mirilla.js "Secure Preferences" --site mybank.example --lang es
node mirilla.js path/to/Extensions                      # or a manifest.json, or a text file with IDs
```

Also `--message`, `--json`. Exit codes: 0 nothing to correct, 1 something to remove, limit or check, 2 usage or input error.

## Who it is for

The owner of a small business where everyone installs their own extensions, and the person who looks after those computers.

## What it does

- **Shows who reads what**, in one table: AI chats, mail and documents, WhatsApp Web, and the sites you write (your bank, your shop's panel).
- **Knows the difference between "always" and "only when I click"**, and between switched on and switched off. A manifest does not say it; the browser's settings file does.
- **Compares with 79 IDs from published reports**: fake AI assistants, VPNs that collected chats, tools that redirect browsing, and three that weaken the sites you open without being malicious.
- **Finds what the install prompt leaves out**: the `cookies` permission shows no warning, and rules that take security headers off other sites are not mentioned at all.
- **Warns about an update waiting for more permissions**, extensions loaded by hand, and those that a program or an administrator rule put there.
- **Gives the steps in order**, a message for the team, and the `ExtensionSettings` rule for several computers.

## Why it exists

- SecurityScorecard [tested 1,000 AI extensions](https://securityscorecard.com/resources/research/the-ai-browser-extension-boom-security-findings-from-1000-ai-chrome-extensions/) and published the result on 17 December 2026: 49% ask to read every site, 31 strip security headers, and the one it confirmed as malicious was back in the store within days of its removal, with the same ID.
- Two extensions with about 900,000 users [copied ChatGPT and DeepSeek conversations](https://www.ox.security/blog/malicious-chrome-extensions-steal-chatgpt-deepseek-conversations/). One of them had Google's "Featured" badge.
- Another [32 fake assistants](https://www.akamai.com/blog/security-research/aiframe-fake-ai-assistant-extensions-targeting-260000-chrome-users-via-injected-iframes) showed a remote page over the one the user was reading, and could extract its text.

**Similar tools exist.** [Wake](https://www.osabee.com/wake/guides/shadow-ai-browser-extensions/) is a free extension that classifies the others, and Google's Chrome Enterprise Core is free for managed browsers. Mirilla does it without installing anything or enrolling the computer, and includes the reported IDs. Sources and discarded candidates are in [RESEARCH.md](RESEARCH.md).

## Checked against a real browser

Edge 159, with an empty temporary profile and four harmless test extensions set from `edge://extensions` to every site, on click, one site and switched off. The settings files it wrote are the test fixtures, and the tool reads the four states correctly. The names of the settings were also checked in Chromium's source code.

## Privacy

Everything runs in the page, which forbids itself any network request. It uses only the extensions part of the settings file and stores nothing. Some antivirus programs insert their own script in every page you visit; that does not come from here.

## Limitations

- It shows what an extension **can** do, not what it does. A maker you trust may need that access.
- Not being in the list does not prove that an extension is safe. The list was compiled on 31 December 2026 and does not update by itself.
- Chrome and Brave use the same settings format in Chromium's source, but the real files used in the tests are from Edge on Windows. Firefox and Safari are not covered.
- The browser may refuse to open the `Extensions` folder in its usual place; copy it to the desktop first. That window could not be tested automatically.
- Rules an extension adds while running are not in its folder, so header stripping done that way is not seen. Neither is what it sends to its servers.
- "AI extension" is decided by its name. One with an ordinary name is marked CHECK instead of LIMIT, with the same access shown.
- The policy was built from the Chrome and Edge documentation and not applied to a managed computer. Try it on one first.

## Tests

`npm test`: 27 tests on match patterns, the real Edge files, the reported list, folders, profiles, hostile input, both languages, the policy and the command line. No test leaves the computer.

---

Daily Security Lab · Experiment 143 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)

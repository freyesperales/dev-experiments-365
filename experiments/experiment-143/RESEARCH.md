# Research — Experiment 143 (Thursday lane: AI agents) · Mirilla

Run date: 2026-12-31 (UTC). The three parallel scouts were not launched: in this session agents could only run in the background, and that is how the run of 25 December ended without a result. The lead agent did the three searches itself (what is new, real pain, what already exists), several at a time.

"Read" means the page was downloaded and the passage used was read. "Summary" means a page reader summarised it.

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [SecurityScorecard — 1,000 AI Chrome extensions](https://securityscorecard.com/resources/research/the-ai-browser-extension-boom-security-findings-from-1000-ai-chrome-extensions/) | 2026-12-17 | 2026-12-31 (read) | primary | 49% ask for every site; 31 strip headers; 1 confirmed malicious, re-listed under the same ID; advice to use ExtensionSettings and runtime_blocked_hosts. |
| 2 | [OX Security — two extensions that copied chats](https://www.ox.security/blog/malicious-chrome-extensions-steal-chatgpt-deepseek-conversations/) | 2025-12-30 | 2026-12-31 (summary) | primary | IDs, what was sent and every 30 minutes. Uninstalling one opens the other in a new tab. |
| 3 | [Microsoft — malicious AI assistant extensions](https://www.microsoft.com/en-us/security/blog/2026/03/05/malicious-ai-assistant-extensions-harvest-llm-chat-histories/) | 2026-03-05 | 2026-12-31 (summary) | primary | Same two IDs, in Chrome and Edge, seen in more than 20,000 organisations. A caption has one ID misspelled; the table matches OX. |
| 4 | [Akamai/LayerX — AiFrame](https://www.akamai.com/blog/security-research/aiframe-fake-ai-assistant-extensions-targeting-260000-chrome-users-via-injected-iframes) | 2026-02-12 | 2026-12-31 (summary) | primary | 32 IDs, remote page laid over the current one, 15 of them aimed at Gmail. |
| 5 | [Malwarebytes — how to remove them](https://www.malwarebytes.com/blog/news/2026/02/how-to-find-and-remove-credential-stealing-chrome-extensions) | 2026-02 | 2026-12-31 (read) | secondary | The same 32 IDs, extracted by script: both lists are identical. |
| 6 | [Akamai/LayerX — productivity extensions](https://www.akamai.com/blog/security-research/when-productivity-extensions-become-attack-platforms) | 2026-09-30 | 2026-12-31 (summary) | primary | 33 IDs in its table (its text says 32). They follow every page visited and obey a remote file. |
| 7 | [DigitBin — are they still available?](https://www.digitbin.com/akamai-malicious-extensions-chrome-edge/) | 2026-11-28 | 2026-12-31 (read) | secondary | The same 33 IDs, extracted by script. None could be installed on that date. |
| 8 | [Nudge Security — VPN and ad blockers that collect chats](https://www.nudgesecurity.com/post/vpn-adblock-extensions-harvest-and-exfiltrate-ai-chat-conversations) | 2025-12 | 2026-12-31 (read) | secondary | The 8 IDs of the Koi Security report (4 Chrome, 4 Edge). |
| 9 | [Cyberpress — the same report](https://cyberpress.org/browser-extension-data-recording/) | no date read | 2026-12-31 (read) | secondary | Confirms 5 of those 8 IDs. |
| 10 | [The Star — the VPN company's answer](https://www.thestar.com.my/tech/tech-news/2025/12/27/cybersecurity-experts-warn-that-this-browser-extension-is-selling-your-chats-with-chatgpt) | 2025-12-27 | 2026-12-31 (search result only) | secondary | It says the processing was optional. The tool says so too. |
| 11 | [G DATA — browser add-ons that spy on AI chats](https://blog.gdatasoftware.com/2026/06/38428-browser-addons-spy-on-ai-chats) | 2026-06 | 2026-12-31 (summary) | primary | Confirms the pattern. It gives one ID for two different extensions, so its IDs were not used. |
| 12 | [SecurityWeek — a banned extension returns](https://www.securityweek.com/extension-banned-for-stealing-ai-chats-returns-to-chrome-store-resumes-malicious-activities/) | 2026-08-11 | 2026-12-31 (search result only) | secondary | One of the two in row 2 came back without the chat theft and with affiliate links. The Netskope original did not load. |
| 13 | [Chrome — permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list) | no date | 2026-12-31 (summary) | primary | Which permissions show a warning. `cookies`, `webRequest` and `scripting` show none of their own. |
| 14 | [Chrome — permission warnings](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings) | 2024-02-05 | 2026-12-31 (read) | primary | An update that adds a warning switches the extension off until the user accepts. |
| 15 | [Chrome — match patterns](https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns) | no date read | 2026-12-31 (downloaded) | primary | Rules used to decide which site each pattern covers. |
| 16 | [Chrome Web Store Help — manage extensions](https://support.google.com/chrome_webstore/answer/2664769?hl=en) | no date | 2026-12-31 (read, English and Spanish) | primary | Site access: "On select", "On specific sites", "On all sites"; "Al seleccionar" in Spanish. |
| 17 | [Chromium source — extension_prefs.cc](https://raw.githubusercontent.com/chromium/chromium/main/extensions/browser/extension_prefs.cc) | main | 2026-12-31 (read) | primary | Names of the settings: `withholding_permissions`, `runtime_granted_permissions`, `disable_reasons`, `location`. |
| 18 | [Chromium source — disable_reason.h](https://raw.githubusercontent.com/chromium/chromium/main/extensions/browser/disable_reason.h) | main | 2026-12-31 (read) | primary | 1 = the user, 2 = the update asks for more permissions. |
| 19 | [Chromium source — manifest.mojom](https://raw.githubusercontent.com/chromium/chromium/main/extensions/common/mojom/manifest.mojom) | main | 2026-12-31 (read) | primary | Numbers of the install source: store, program, by hand, policy, part of the browser. |
| 20 | [Chromium source — ExtensionSettings](https://raw.githubusercontent.com/chromium/chromium/main/components/policy/resources/templates/policy_definitions/Extensions/ExtensionSettings.yaml) | main | 2026-12-31 (read) | primary | `removed`, `runtime_blocked_hosts`, what an entry inherits, and the problem with `debugger` in Chrome 155 to 158. |
| 21 | [Microsoft — ExtensionSettings in Edge](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-manage-extensions-ref-guide) | no date read | 2026-12-31 (read) | primary | Same rule in Edge; example with `*` and blocked sites; an extension follows one entry only. |
| 22 | [Chrome Web Store — policy changes](https://developer.chrome.com/blog/cws-policy-updates-2026) | 2026-07-01 | 2026-12-31 (read) | primary | Since 1 August, only strictly necessary data and with a prominent notice. |
| 23 | [Cloud Security Alliance — Claude in Chrome](https://cloudsecurityalliance.org/blog/2026/09/04/top-6-claude-in-chrome-security-risks-to-model-before-you-roll-it-out) | 2026-09-04 | 2026-12-31 (summary) | secondary | Keep mail and consoles out of the profile where an agent works. Basis of the advice on `debugger`. |
| 24 | [Osabee — find AI extensions at work](https://www.osabee.com/wake/guides/shadow-ai-browser-extensions/) | no date | 2026-12-31 (summary) | what exists | A script over manifests "cannot show whether an extension is enabled" nor how it was installed. The settings file can. |
| 25 | [NexGenData — CRXcavator is gone](https://dev.to/nexgendata/crxcavator-is-dead-heres-how-to-audit-chrome-extensions-in-2026-3n7m) | 2026 | 2026-12-31 (search result only) | what exists | The best-known free analyser is offline. Written by a competitor. |

25 sources: 22 opened, 3 seen only as search results. The IDs of rows 4 and 6 were compared by script with rows 5 and 7.

**Experiment of our own:** Edge 159 with an empty temporary profile, headless, and four harmless extensions. Setting them from `edge://extensions` confirmed that "on click" is `withholding_permissions: true` with an empty `runtime_granted_permissions`, that the allowed sites appear there, and that `active_permissions` still lists every site. A tool that read only that last field would be wrong.

## Judge

Usefulness to a small business × freshness × feasibility in one run × shareability, 1 to 5 each.

| Candidate | U | F | V | S | Total | Decision |
|---|---|---|---|---|---|---|
| Browser extensions that can read AI chats, mail and bank | 5 | 5 | 5 | 5 | 625 | **Built** |
| Checker for the MCP SDK flaw that leaks OAuth secrets (CVE-2026-104850) and MCP Inspector | 2 | 5 | 4 | 2 | 80 | For developers; experiment 124 already checks MCP versions |
| Plan to separate the browser profile where an AI agent works | 4 | 4 | 3 | 3 | 144 | A guide more than a tool; its main advice is included here |
| Malicious skills on skills.sh ([Vercel bulletin](https://vercel.com/kb/bulletin/security-bulletin-malicious-agent-skills-listed-on-skills-sh), seen only as a title) | 2 | 5 | 4 | 3 | 120 | Experiment 130 already reviews skills before installing |

Not repeated: experiment 110 reads OAuth permissions of Google and Microsoft, 130 reviews Claude Code plugins, and 137 reviews a chatbot's instructions. None looks at the browser.

# Research — experiment 117 (Thursday 2026-12-03, lane: AI agents)

Three scouts ran in parallel (what is rising, real defender pain, what already exists). The lead then
re-fetched the sources the tool depends on with `curl` and read them: the n8n node definitions, the nine
advisories, the CISA catalogue and the documentation quotes. Every link below was opened today, 2026-12-03.
"Lead" means fetched and read by the lead; "scout" means opened by a scout and reported with its content.

## Primary sources

### n8n source code (branch master) — parameter names and defaults the rules rely on
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/nodes/Webhook/description.ts | no date (master today) | lead | Webhook `authentication`: `basicAuth`, `headerAuth`, `jwtAuth`, `n8nOAuth2`, `none`; **default `none`**. Options `ignoreBots` and `ipWhitelist` (label "IP(s) Allowlist", "Leave empty to allow all IPs"). |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/nodes/Form/v2/FormTriggerV2.node.ts | no date | lead | Form Trigger `authentication`: `basicAuth`, `n8nUserAuth` (from 2.6), `none`; default `none`. Builder hint in the code: "n8n exposes inbound trigger URLs publicly by design." |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/nodes/Form/interfaces.ts | no date | lead | `FORM_TRIGGER_AUTHENTICATION_PROPERTY = 'authentication'`. |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/@n8n/nodes-langchain/nodes/trigger/ChatTrigger/ChatTrigger.node.ts | no date | lead | Chat Trigger: `public` default `false`; `authentication` `basicAuth` / `n8nUserAuth` / `none`, default `none`; `allowedOrigins` default `*`. |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/@n8n/nodes-langchain/nodes/mcp/McpTrigger/McpTrigger.node.ts | no date | lead | MCP Server Trigger (`mcpTrigger`): `authentication` `none` / `n8nOAuth2` / `bearerAuth` / `headerAuth`, **default `none`**. |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/@n8n/nodes-langchain/nodes/mcp/McpClientTool/McpClientTool.node.ts | no date | lead | MCP Client tool node is `mcpClientTool`; its tools live on another server, so they are not in the workflow file. |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/nodes/ExecuteCommand/ExecuteCommand.node.ts | no date | lead | `executeCommand`, parameter `command`, `usableAsTool: true` (it can be handed to an AI agent as a tool). |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/nodes/HttpRequest/V3/Description.ts | no date | lead | HTTP Request keeps headers, query and body as `headerParameters.parameters[] {name, value}` etc.: that is where pasted keys end up. |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/@n8n/nodes-langchain/nodes/tools/ToolCode/ToolCode.node.ts | no date | lead | Code Tool is `toolCode` (`jsCode`, `pythonCode`). |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/nodes/EmailReadImap/v2/EmailReadImapV2.node.ts | no date | lead | Email Trigger (IMAP) is `emailReadImap`. |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/package.json | no date | lead | List of built-in nodes: confirmed the names used for triggers (Gmail, Outlook, Telegram, WhatsApp, Slack, Typeform, JotForm) and for sensitive nodes (Ssh, Files/ReadWriteFile, Git, Ftp, Postgres, MySql). |
| https://raw.githubusercontent.com/n8n-io/n8n/master/packages/@n8n/nodes-langchain/package.json | no date | lead | Version 3.5.0; lists Agent, AgentTool, ToolCode, ToolWorkflow, ToolVectorStore, McpClient, McpClientTool, McpRegistryClientTool, McpTrigger, ChatTrigger. |
| https://api.github.com/repos/n8n-io/n8n/contents/packages/@n8n/nodes-langchain/nodes/tools | no date | lead | Tool folders today: ToolCalculator, ToolCode, ToolSearXng, ToolThink, ToolVectorStore, ToolWikipedia, ToolWolframAlpha, ToolWorkflow. (There is no ToolHttpRequest folder on master any more; the name is still recognised for older exports.) |

### Advisories (GitHub Advisory Database API, one request per advisory) and exploitation
| URL | Published | By | Takeaway |
|---|---|---|---|
| https://api.github.com/advisories/GHSA-v98v-ff95-f3cp | 2025-12-22 | lead | CVE-2025-68613, critical 9.9, RCE via expression injection. `>= 0.211.0, < 1.120.4` → 1.120.4; `>= 1.121.0, < 1.121.1` → 1.121.1. |
| https://api.github.com/advisories/GHSA-62r4-hw23-cc8v | 2025-12-26 | lead | CVE-2025-68668, critical 9.9, command execution in the Pyodide Python Code node. `>= 1.0.0, < 2.0.0` → 2.0.0. |
| https://api.github.com/advisories/GHSA-v364-rw7m-3263 | 2026-01-06 | lead | CVE-2026-21877, critical 9.9, RCE via arbitrary file write. `>= 0.123.0, < 1.121.3` → 1.121.3. |
| https://api.github.com/advisories/GHSA-v4pr-fm98-w9pg | 2026-01-07 | lead | CVE-2026-21858, critical 10.0, unauthenticated file access via webhook request handling. `>= 1.65.0, < 1.121.0` → 1.121.0. |
| https://api.github.com/advisories/GHSA-5xrp-6693-jjx9 | 2026-01-27 | lead | CVE-2026-1470, critical 9.9, RCE via expression evaluation. Fixed in 1.123.17, 2.4.5, 2.5.1. |
| https://api.github.com/advisories/GHSA-75g8-rv7v-32f7 | 2026-02-25 | lead | CVE-2026-27493, critical 9.0, unauthenticated expression evaluation via the Form node. Fixed in 1.123.22, 2.9.3, 2.10.1. |
| https://api.github.com/advisories/GHSA-q5f4-99jv-pgg5 | 2026-04-29 | lead | CVE-2026-42231, critical 10.0, prototype pollution in the XML webhook body parser → RCE. Fixed in 1.123.32, 2.17.4, 2.18.1. |
| https://api.github.com/advisories/GHSA-c8xv-5998-g76h | 2026-05-14 | lead | CVE-2026-44789, critical 9.9, HTTP Request node pagination prototype pollution → RCE. Fixed in 1.123.43, 2.20.7, 2.22.1. |
| https://api.github.com/advisories/GHSA-wrwr-h859-xh2r | 2026-05-14 | lead | CVE-2026-44791, critical 9.9, XML node prototype pollution patch bypass. Fixed in 1.123.43, 2.20.7, 2.22.1. |
| https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json | catalogue 2026.11.30 (1,810 entries) | lead | The only n8n entry is CVE-2025-68613, added 2026-03-11. |
| https://github.com/n8n-io/n8n/security/advisories | newest 2026-11-26 | scout | n8n publishes more advisories on its own page than the global database holds (two recent GHSA ids returned 404 from the global API when the lead tried them), so the tool's list is declared incomplete. |
| https://registry.npmjs.org/n8n | today | lead | dist-tags today: stable 2.49.9, latest 2.50.6, 1.x line at 1.123.103. |
| https://censys.com/advisory/cve-2026-21858 | disclosure 2026-01-07 | scout | Censys counted 26,512 exposed n8n hosts. |

### n8n documentation
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://docs.n8n.io/workflows/export-import/ | no date | lead | "Exported workflow JSON files include credential names and IDs. While IDs aren't sensitive, the names could be" and "HTTP Request nodes may contain authentication headers when imported from cURL." |
| https://docs.n8n.io/hosting/securing/security-audit/ | "last updated 1 month ago" | lead | `n8n audit` runs by CLI, API (as instance owner) or the n8n node and gives five reports, including "Unprotected webhooks in the instance". It needs a running instance; it does not read an exported file. |
| https://docs.n8n.io/hosting/securing/blocking-nodes/ | no date | lead | "By default, n8n blocks the Execute Command (n8n-nodes-base.executeCommand) and Local File Trigger" nodes; `NODES_EXCLUDE` replaces that default list. |
| https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-langchain.chattrigger/ | no date | lead | Authentication "None: The chat doesn't use authentication. Anyone can use the chat." |
| https://docs.n8n.io/deploy/host-n8n/configure-n8n/security/security-checklist.md | no date | scout | Production checklist: authenticate webhooks, block Execute Command, SSH and Read/Write Files. |
| https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/use-environment-variables/security.md | no date | scout | `N8N_RESTRICT_FILE_ACCESS_TO` is empty by default. |

### Frameworks
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://genai.owasp.org/llmrisk/llm01-prompt-injection/ | OWASP Top 10 for LLM Applications 2025 | lead | "Indirect prompt injections occur when an LLM accepts input from external sources, such as websites or files." Basis for treating an inbox or chat-app trigger as untrusted text. |
| https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/ | 2025-12-09 | scout | Agentic Top 10 exists; the list itself is in a PDF nobody opened, so it is not quoted. |

## Secondary sources and defender pain
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/ | 2025-06-16 | lead | The three capabilities whose combination lets an attacker steal data: access to private data, exposure to untrusted content, ability to communicate externally. The `agent_trifecta` rule is this, checked on the tools of each agent. |
| https://blog.gitguardian.com/n8n-security-encryption-key-compromise/ | 2026-08-05 | lead | "4,576 unique n8n API tokens associated with 1,255 hostnames" in public GitHub commits; of 896 reachable instances, 321 accepted at least one token. (API tokens, not keys inside workflow files.) |
| https://community.n8n.io/t/default-auth-for-newly-created-webhooks/114890 | 2025-05-13 | scout | A user asks for a default authentication for new webhooks; no answer from the team. |
| https://community.n8n.io/t/securing-n8n-instance/130059 | 2025-06-10 | scout | Chat Trigger on a website: "how can I properly protect my instance from abuse?" Answer: CORS is `*` by default and does not stop non-browser clients. |
| https://community.n8n.io/t/does-workflow-export-include-credentials-or-sensitive-data/182892 | 2025-09-06 | scout | Before sharing or selling a workflow: "It can contain sensitive information, if you add it in plain text." |
| https://community.n8n.io/t/how-do-i-share-my-workflow-if-it-contains-sensitive-data-such-as-api-keys-etc/64383 | 2024-12-06 | scout | Same question a year earlier. |
| https://community.n8n.io/t/how-do-you-prevent-prompt-injection-in-ai-enabled-automation-workflows/316768 | 2026-09-26 | scout | A reply describes real injection attempts against a clinic's WhatsApp bot (no compromise). |
| https://www.vulncheck.com/blog/n8n-needs-more-kev | 2026-03-20 | scout | Vendor claim that more n8n flaws are exploited than the CISA catalogue lists. Not used as fact. |

## What already exists and why it falls short
| URL | By | What it does | Gap |
|---|---|---|---|
| https://docs.n8n.io/hosting/securing/security-audit/ (`n8n audit`) | lead | Official audit of a running instance. | Needs the instance and owner access; no pasted keys, no AI agents; cannot be used on a template you were sent. |
| https://github.com/MohibShaikh/FlowGuard | scout | 9 rules on exported JSON incl. unauthenticated webhooks, plaintext secrets, "AI Agent Tool Access". | CLI only, AGPL-3.0, SARIF/JSON output for developers; English. The closest competitor. |
| https://pypi.org/project/flowsentry/ (0.1.0, 2026-09-06) | scout | 18 rules with a fix line. | Python, no browser, no AI-agent rule. |
| https://github.com/onyxaholguin-cyber/n8n-workflow-audit | scout | 13 rules, Node, zero dependencies. | No reachability, no agents. |
| https://github.com/jfengg3/n8n-scanner | scout | Browser scanner mapped to OWASP LLM / Agentic. | Rules not documented; hosted on a third-party domain. |
| https://github.com/lorenzespinosa/n8n-lint | scout | 16 lint rules incl. what leaks when sharing. | No webhook or agent rule. |
| https://community.n8n.io/t/scanning-workflow-exports-for-leaked-secrets-before-sharing-them-small-tool/317861 (2026-09-30) | scout | Python CLI for leaks before sharing. | Secrets only. |
| https://raw.githubusercontent.com/splx-ai/agentic-radar/main/README.md | scout | Agent-graph scanner with an n8n mode. | Python; no webhook or secret rules. |

Honest reading: scanners for n8n exports exist (at least six, two in the browser). None of the ones opened
answers in Spanish, explains in plain words, or tells the story door by door: **who can ring → what they reach →
which agent and tools read their text**. That is the only reason this tool is not a seventh copy, and the README
says so.

## JUDGE
Scores 1–5: usefulness to a small business × freshness × feasibility in one run × shareability.

| Candidate | Useful | Fresh | Feasible | Shareable | Product | Note |
|---|---|---|---|---|---|---|
| **A. Timbre — n8n workflow read door by door (doors, reach, agent tools, keys, share leaks, version)** | 4 | 4 | 5 | 4 | **320** | Small teams build on n8n; the defaults (`none`) are verified in source; nine critical advisories in a year; differentiated by reachability + plain EN/ES. |
| B. Dangerous `.git/config` detector before opening a repo with an agent (mcp-server-git GHSA-h2g3-rwxm-xfm3 and GHSA-6663-fm5v-gqm5, 2026-11-18/27) | 2 | 5 | 4 | 3 | 120 | Freshest, but the audience is developers, and it overlaps experiment 093 (agent config in a repo). Kept for a Sunday. |
| C. "Is my AI stack in the exploited-flaws catalogue?" (paste n8n / LiteLLM / Langflow version) | 3 | 4 | 4 | 3 | 144 | Useful, but thin as a tool; its n8n part was folded into A as the optional version box. |
| D. Auditor of the OpenAPI "actions" schema of custom GPTs / Copilot Studio agents | 3 | 3 | 3 | 3 | 81 | No competition search was done; too little static signal in a schema. |

**Picked: A.** Novel against the ledger: 093 audits agent config files in a repo, 097 reads an MCP `tools/list`,
103 finds hidden text, 110 explains OAuth scopes. None reads an automation workflow.

## What could not be verified (and is therefore not claimed)
- That n8n omits parameters equal to their default from the export is assumed from how exports look and from
  the defaults in the source; the tool states the consequence ("no `authentication` field = None") in its tests.
- Reddit, Hacker News and the Make/Zapier forums were not read. NVD did not load for the scout.
- Last-commit dates and star counts of the competing tools were not visible to the scout and are not given.
- No active-exploitation claim is made beyond the one CISA catalogue entry.

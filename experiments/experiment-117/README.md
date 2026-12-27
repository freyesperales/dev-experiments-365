# Timbre

> **Use [Timbre 1.1](../experiment-139/) instead.** This version compares n8n with only nine advisories and calls versions such as 2.49.9 "not affected" when they are.

An n8n workflow has doors: a webhook, a form, a chat, an MCP server, an inbox. Paste the workflow's JSON and see who can ring each one, and what a stranger reaches once inside: a command on your server, your data, an AI agent and its tools.

En español: pega el JSON de un flujo de n8n y mira quién puede iniciar cada disparador (webhook, formulario, chat, servidor MCP, casilla de correo) y hasta dónde llega un desconocido: comandos, tus datos, un agente de IA y sus herramientas.
También muestra las claves escritas en texto plano y lo que viaja con el archivo al compartirlo. Funciona en tu navegador, sin cuenta y sin subir nada.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-117/ (add `?lang=es` for Spanish)

("Timbre" is Spanish for doorbell.)

## Sample run

`node timbre.js --demo agent` reads a built-in example: a public website chat connected to an AI agent that has a database tool and an email tool. Real output:

```text
Fix before this workflow stays online.

Workflow: Support chat (6 nodes)

Doors: who can start this workflow
  [FIX] Website chat — Chat
      anyone who has the address, no password
      From here it reaches: AI agent Support agent (3 tools)

[FIX] "Support agent" combines the three things that make data leaks possible
  It reads text written by strangers (through "Website chat"), it has a tool that reaches your private data, and it has a tool that can send something out. An instruction hidden in a message can tell it to look up data and send it away.
    - Look up orders — postgresTool → read or change your data
    - Send email — gmailTool → read and send your email
    - Calculator — toolCalculator → low-risk helper
  What to do: Break one of the three: split it in two agents (one reads the outside text and has no tools, one has tools and never sees raw outside text), make the sending tool fixed (fixed recipient, fixed address), or add a human approval step before anything is sent.

[CHECK] The chat "Website chat" is public and has no authentication
  Anyone can talk to it, also from a script, not only from your website. The Allowed Origins (CORS) setting only limits browsers.
  What to do: If it is for your team, set Authentication to Basic Auth or n8n User Auth. If it is for customers, keep it public but give the agent only the tools a stranger may use, and put a request limit in front of n8n (reverse proxy or firewall).

[CHECK] Anyone can spend your AI credits through "Website chat"
  Each message or request that arrives here runs an AI model that you pay for. A script can send thousands.
  What to do: Add authentication, or a request limit in front of n8n, and set a monthly spending limit in the account of your AI provider.

[NOTE] What else travels with this file when you share it
  None of this is a password. n8n itself warns that credential names can be sensitive, depending on how you named them.
    - meta.instanceId
    - credentials: OpenAI - company card, Shop database (admin), Gmail owner
  What to do: Use the clean copy (the button below, or --clean on the command line) if you publish or sell the workflow.

[NOTE] The file does not say which n8n version runs it
  Several critical flaws of 2026 could be used through a public webhook or form without logging in.
  What to do: Type your version in the box (n8n shows it under Help → About) to compare it with the list.
```

Exit code 1 (something to fix). With `--lang es` the same report comes in Spanish.

## Run it

```sh
node timbre.js my-workflow.json                      # report in English
node timbre.js my-workflow.json --lang es            # en español
node timbre.js my-workflow.json --n8n-version 1.120.0   # also compare your n8n version with nine critical advisories
node timbre.js my-workflow.json --clean shareable.json  # write a copy that is safer to share
n8n export:workflow --all | node timbre.js -         # every workflow of an instance
```

No install, no dependencies, Node 18 or newer. Or open the live demo and paste. To get the JSON: in n8n open the workflow, three-dot menu, **Download**.

Exit codes: `0` nothing to fix, `1` something to fix, `2` the file could not be read. `--json` prints the result for scripts (key values are never included).

## What it reads

| Question | What Timbre looks at |
|---|---|
| Who can start this workflow? | Webhook, Form Trigger, Chat Trigger and MCP Server Trigger with their `authentication` setting. In n8n all four start as **None**; a missing setting in the export means None. The Chat Trigger is private until "Make Chat Publicly Available" is on. An IP allowlist counts as a lock. |
| Who can put text into it? | Triggers that receive messages from outside (IMAP email, Gmail, Outlook, Telegram, WhatsApp, Slack, Typeform, JotForm): the connection is authenticated, the sender is not. |
| What can they reach? | Timbre follows the connections from each door: Execute Command and SSH (and whether the command is built from incoming data), files, database queries with an expression inside the query text, HTTP Request nodes whose address depends on the request. |
| Is there an AI agent on the way? | For each agent reached from an open door or an inbox it lists the tools and says what they add up to: code or commands (fix), private data plus a way to send it out (fix), one of the two (check), tools this file cannot show such as a sub-workflow or an external MCP server (check), or nothing powerful (note). |
| Are keys written in the nodes? | About 15 key formats (OpenAI, Anthropic, AWS, GitHub, Slack, Google, Stripe, SendGrid, Telegram, private keys, JWT, Bearer and Basic values, passwords and keys inside URLs) plus literal values in headers named like `Authorization` or `X-API-Key`. Shown shortened, never in full. |
| What travels with the file? | Pinned test data (with a count of email addresses and keys in it), the instance id, credential names, webhook paths, static data. |
| Is my n8n version affected? | Optional. Nine critical advisories from the GitHub Advisory Database (2025-12 to 2026-05) with the first fixed version of each branch, and the one that is in the CISA catalogue of exploited flaws. |

The **clean copy** removes pinned data, instance id, credential names and ids, webhook ids and the keys it recognised. Keys in a format Timbre does not know stay in, so read the copy before you publish it.

## Who it is for

- The owner of a small business who had a workflow built, or bought a template, and wants to know what it exposes before turning it on.
- The person who builds the automations and wants a second look before handing them over or selling them.

## Why it exists

- In the n8n source code the Webhook, Form Trigger, Chat Trigger and MCP Server Trigger all default to `authentication: none`; a comment in the code says "n8n exposes inbound trigger URLs publicly by design" ([Webhook](https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/nodes/Webhook/description.ts), [Form Trigger](https://raw.githubusercontent.com/n8n-io/n8n/master/packages/nodes-base/nodes/Form/v2/FormTriggerV2.node.ts), [MCP Server Trigger](https://raw.githubusercontent.com/n8n-io/n8n/master/packages/@n8n/nodes-langchain/nodes/mcp/McpTrigger/McpTrigger.node.ts)).
- The official check, [`n8n audit`](https://docs.n8n.io/hosting/securing/security-audit/), reports unprotected webhooks but needs a running instance and owner access. It cannot read a template somebody sent you, and it does not look at AI agents or pasted keys.
- n8n's own [export page](https://docs.n8n.io/workflows/export-import/) warns that exports "include credential names and IDs" and that "HTTP Request nodes may contain authentication headers when imported from cURL". People keep asking about it in the forum ([2024](https://community.n8n.io/t/how-do-i-share-my-workflow-if-it-contains-sensitive-data-such-as-api-keys-etc/64383), [2025](https://community.n8n.io/t/does-workflow-export-include-credentials-or-sensitive-data/182892)).
- An agent that reads untrusted text, reaches private data and can send something out is the combination Simon Willison calls [the lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/); OWASP lists [prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) first in its Top 10 for LLM applications.

Other scanners for n8n exports exist ([FlowGuard](https://github.com/MohibShaikh/FlowGuard), [flowsentry](https://pypi.org/project/flowsentry/) and others listed in [RESEARCH.md](RESEARCH.md)). They are rule lists for developers, in English. Timbre is narrower: it tells the story door by door in plain English or Spanish, follows the path to the agent's tools, and runs in a page that blocks its own network access.

## Limitations

- It reads one file. It cannot see the settings of your n8n, a reverse proxy in front of it, what is inside a sub-workflow, or the tools of an external MCP server. It says so when it meets one.
- "A missing `authentication` field means None" rests on the defaults in the n8n source and on how exports look; it was not confirmed against a written rule in the documentation.
- "Reaches" means there is a path of connections. It does not evaluate IF or Switch conditions, so a check in the middle of the path is not taken into account.
- "Built from incoming data" means the command or query contains an expression (`{{ … }}`). Timbre does not trace which field the expression reads.
- Key detection is by format. A key with no recognisable shape, outside a header named like a secret, is not found.
- Node names come from the n8n source on 2026-12-03 (nodes-langchain 3.5.0). Unknown triggers are shown as "event from a connected service"; unknown agent tools as "another tool".
- The version list holds nine critical advisories verified on 2026-12-03. It is not complete: n8n publishes more on [its advisories page](https://github.com/n8n-io/n8n/security/advisories).
- A clean result is not a security audit.

## Tests

```sh
node --test test/*.test.js
```

28 tests on local fixtures (every key in them is invented): doors and defaults, reachability, agent tool combinations, key formats, pinned data, the clean copy, the version list, odd input, both languages and the command line.

## Licence

MIT. See [LICENSE](LICENSE).

---

Daily Security Lab · Experiment 117 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)

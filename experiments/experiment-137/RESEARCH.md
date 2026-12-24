# Research — Experiment 137 (Thursday 2026-12-24, lane: AI agents)

Three scouts ran in parallel (what is new, real defender pain, what exists and why it falls short). The lead agent then opened the sources the rules depend on. Every link in the tables was opened during this run on **2026-12-24**; "Opened by" says by whom. Most pages were read through a text extractor. "No date" means the page shows none.

Already covered by this lab and excluded: repo agent config (093/094), MCP tool poisoning (097), hidden text in pages and emails (103), OAuth scopes (110), n8n (117), MCP client supply chain (124), plugin and skill review (130). A chatbot-instructions checker was the runner-up of experiment 130.

## Primary sources

| # | Source | Source date | Opened by | Takeaway |
|---|---|---|---|---|
| 1 | https://genai.owasp.org/llm2026/ | 2026-10-27 | lead | The 2026 OWASP list for LLM applications: ten entries with new numbers. |
| 2 | https://genai.owasp.org/llm2026/llm082026-hidden-context-exposure/ | 2026-10-27 (list) | lead, scout | "Do not embed credentials, secrets, or security-critical configuration directly in the system prompts"; critical controls must not be delegated to the LLM. |
| 3 | https://genai.owasp.org/llm2026/llm032026-excessive-agency/ | 2026-10-27 (list) | lead | Human approval of high-impact actions, authorization in code, actions run in the context of the specific user, minimum tools. |
| 4 | https://genai.owasp.org/llm2026/llm022026-sensitive-information-disclosure/ | 2026-10-27 (list) | lead | Never store secrets, credentials or regulated data in system prompts; authorize before retrieval. |
| 5 | https://genai.owasp.org/llm2026/llm072026-misinformation/ | 2026-10-27 (list) | lead | Ground claims in current sources; one scenario is an agent that approves a refund against the terms. |
| 6 | https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html | no date | lead, scout | "Require explicit approval for high-impact or irreversible actions"; take the caller's identity from the authenticated session, never from a request parameter. Basis of the `whose` rules. |
| 7 | https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-prompt-leak | no date | lead, scout | "no method is foolproof"; leave out proprietary details the task does not need. |
| 8 | https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools | no date | lead, scout | Tool fields: `name`, `description`, `input_schema`, `input_examples`. |
| 9 | https://developers.openai.com/api/docs/guides/function-calling | no date | lead, scout | Function fields `type`, `name`, `description`, `parameters`, `strict` at the top level; `namespace` with `tools`. The page does not document the older shape nested under `function`; the tool accepts it as well. |
| 10 | https://aistudio.google.com/docs/function-calling | no date | lead | `name`, `description`, `parameters`. First 100,000 characters read; the `functionDeclarations` wrapper is accepted but was not confirmed on the part read. |
| 11 | https://modelcontextprotocol.io/specification/2025-11-25/schema | 2025-11-25 (version) | lead, scout | `inputSchema`, `annotations`; `readOnlyHint` defaults to false, `destructiveHint` to true; all are hints. |
| 12 | https://developers.openai.com/api/docs/actions/production | no date | lead, scout | `x-openai-isConsequential`: true always asks; false offers "always allow"; absent means false for GET and true for the rest. |
| 13 | https://developers.openai.com/api/docs/actions/authentication | no date | scout | Authentication is set in the editor, not in the schema, so a file cannot show that it is missing. |
| 14 | https://help.openai.com/en/articles/8770868-gpt-builder | no date | lead, scout | Custom GPTs were retired on 2026-12-11 (some workspaces on 2027-02-28). The tool is therefore not built around them. |
| 15 | https://learn.microsoft.com/en-us/microsoft-copilot-studio/configuration-end-user-authentication | 2026-10-22 | lead, scout | "No authentication" lets anyone who has the link chat with the agent. |
| 16 | https://loyaltylobby.com/wp-content/uploads/2024/02/Air-Canada-Tribunal-2024bccrt149.pdf | 2024-02-14 | lead, scout | Moffatt v. Air Canada, 2024 BCCRT 149 (third-party copy of the decision, quoted text read in the PDF): "responsible for all the information on its website"; $812.02 ordered. |
| 17 | https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai | updated 2026-11-27 | lead | The AI Act became applicable on 2026-08-02 with exceptions; people should be made aware that they are interacting with a machine. |
| 18 | https://artificialintelligenceact.eu/article/50/ | no date | lead | Text of article 50(1) and its exception when it is obvious (unofficial copy). |
| 19 | https://www.sej.co.jp/company/important/185581.html | 2026-12-23 | lead, scout | Unauthorized access to the server of a chatbot provider; up to 25,006 customer records entered in chat forms may have leaked. Why a chat should not collect sensitive data. The notice does not link it to prompts. |

## Evidence and defender pain

| # | Source | Source date | Opened by | Takeaway |
|---|---|---|---|---|
| 20 | https://salt.security/blog/the-rise-and-fall-of-guardrails | 2026-12-15 | lead, scout | About 20 public chatbots of large companies: system prompts obtained, no personal data and no harmful action. The author sells security products. |
| 21 | https://incidentdatabase.ai/cite/622/ | 2023-12-18 | scout | Dealership bot "agreed" to sell a car for $1. A prank; no ruling found that it was binding. |
| 22 | https://github.com/imMamdouhaboammar/whatsapp-agent/pull/466 | 2026-12-16 | scout | An audit finding in a WhatsApp agent: a customer could receive other customers' names. |
| 23 | https://github.com/OffCmfrt/whatsappbot/pull/5 | 2026-09-17 | scout | Fix that stops showing phone and address to whoever gives an order number. |
| 24 | https://discuss.ai.google.dev/t/6-000-in-unauthorized-gemini-api-charges-from-a-vite-built-client-bundle-requesting-billing-review/142877 | 2026-04-29 | scout | Self-reported: about $6,000 in 40 minutes from a key in the browser bundle (candidate B). |
| 25 | https://news.stonybrook.edu/computer-science/study-finds-half-of-42-ai-chat-platforms-leak-conversation-titles-to-third-party-trackers/ | 2026-12-10 | scout | 21 of 42 AI chat platforms sent conversation titles to trackers (candidate B). |

## What already exists and why it falls short for a small business

Vendor claims come from their own pages; none of these tools was run.

| # | Tool | Source date | Opened by | Gap |
|---|---|---|---|---|
| 26 | https://www.opensecureai.com/tools/analyze | no date | lead, scout | The closest: grades a pasted prompt in the browser (secrets, injection resistance, least privilege). The page does not mention reading tool definitions or suggesting fixes, and does not state its languages. |
| 27 | https://github.com/AryaanSheth/promptlint | pushed 2026-06-03 | lead, scout | Local linter for prompts (secrets, personal data, injection wording, token cost). Command line and VS Code; no mention of tools. |
| 28 | https://github.com/NVIDIA/garak | pushed 2026-12-22 | scout | Python CLI that probes a running model. |
| 29 | https://www.promptfoo.dev/docs/red-team/configuration/ | no date | scout | Red teaming of a live system; needs a setup and a model. |
| 30 | https://github.com/snyk/agent-scan | pushed 2026-12-24 | scout | Reads MCP tools, but needs an account and uploads names and descriptions. |
| 31 | https://github.com/cisco-ai-defense/mcp-scanner | pushed 2026-12-24 | scout | Python CLI that looks for malicious MCP tools, not for missing approval. |
| 32 | https://github.com/stoplightio/spectral-owasp-ruleset | pushed 2026-01-22 | scout | OpenAPI rules; nothing on confirmation. |
| 33 | https://docs.lakera.ai/docs/quickstart | no date | scout | Hosted runtime filter with an account. |
| 34 | https://wtool.dev/tools/prompt-scanner | no date | scout | Browser scan for secrets and injection only. |

Not verified: whether the "no upload" claims above are true, similar free checkers that appeared only in search results, and the consoles of OpenAI, Anthropic and Microsoft. No December incident was found that involved a small business's chatbot instructions; applying the evidence to them is an inference.

## Candidates and judge

Score = usefulness to a small business × freshness × feasibility in one run × shareability (1–5 each).

| Candidate | Use | Fresh | Feasible | Share | Total |
|---|---|---|---|---|---|
| **A. Chatbot instructions and tools, read together before publishing** | 5 | 4 (OWASP 2026 list, Salt 12-15) | 5 | 5 | **500** |
| B. "What does your chat page give away": AI keys, prompts and trackers in the page source | 4 | 4 | 4 | 4 | 256 |
| C. What personal data a chatbot collects (form fields, retention, notice) | 4 | 5 (7-Eleven Japan 12-23) | 4 | 3 | 240 |
| D. Tool definitions only | 3 | 3 | 5 | 3 | 135 |

**Pick: A**, with D inside it, because a rule such as "only show customers their own order" can only be judged next to the tool that looks up orders. C contributed the rule about card details and ID photos. B overlaps with 104, 108 and 109.

## Decisions and assumptions

- Two levels on purpose: FIX for what can be seen in the paste, ASK for what depends on the server. A JSON definition cannot prove that a check is missing.
- No score or grade: fixed patterns cannot certify a prompt.
- The suggested trials are plain customer questions, not bypass techniques, and are meant for the owner's own bot with test data.
- `derrame.js` is an unmodified copy of experiment 120, used only for its key formats and fake keys.

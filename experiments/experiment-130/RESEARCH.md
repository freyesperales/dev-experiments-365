# Research — Experiment 130 (Thursday 2026-12-17, lane: AI agents)

Three scouts ran in parallel (what is rising, real defender pain, what exists and why it falls short); the run then re-opened the primary documentation it builds on. Every link below was opened during this run on **2026-12-17**. "No date" means the page shows none.

Already covered by this lab and excluded: repo agent-config audit (093/094 Leashcheck, one rule on hooks in `settings.json`), MCP `tools/list` poisoning (097), hidden text in pages and emails (103), OAuth scopes of assistants (110), n8n workflows (117), MCP client config supply chain (124).

## Primary sources (specs, vendor docs, advisories, issue trackers)

| # | Source | Source date | Takeaway |
|---|---|---|---|
| 1 | https://code.claude.com/docs/en/plugins/security | no date | "A Claude Code plugin you install can execute arbitrary code on your machine with your user privileges." Hooks, monitors, MCP/LSP servers run outside the sandbox; `bin/` goes on the Bash tool's PATH; the **Will install** section "shows that a hook exists but not what it runs"; auto-update means "the files you reviewed can change on disk". Install warning text quoted. |
| 2 | https://code.claude.com/docs/en/plugins-reference | no date | Exact manifest: `.claude-plugin/plugin.json`, `name` the only required key; `hooks` / `mcpServers` / `lspServers` / `experimental.monitors` take a path, inline object or array; hooks files wrap the map in `"hooks"`; `.mcpb`/`.dxt` bundle URLs are downloaded; `userConfig.sensitive` decides credential store vs `settings.json`; `version` pins users; reserved-name table (`claude-`, `anthropic-`, `cc-plugin-`, "official"), and "Claude Code still installs and loads a plugin whose name they refuse"; paths must start with `./` and stay inside the root. |
| 3 | https://code.claude.com/docs/en/skills | no date | SKILL.md frontmatter fields (`allowed-tools`, `hooks`, `shell`, `disable-model-invocation`, …); `` !`command` `` at line start or after whitespace and ```` ```! ```` blocks run before Claude sees the skill; "Injected commands never prompt for permission while the skill renders"; `disableSkillShellExecution`; "A skill can grant itself broad tool access, so review the `allowed-tools`…". |
| 4 | https://code.claude.com/docs/en/hooks | no date | Event → `matcher` → `hooks[]` with `type` (`command`, `http`, `mcp_tool`, `prompt`, `agent`); events include `PreToolUse`, `PostToolUse`, `SessionStart`, `UserPromptSubmit`; exit code 2 blocks. (scout 3) |
| 5 | https://code.claude.com/docs/en/plugin-marketplaces | no date | `.claude-plugin/marketplace.json` requires `name`, `owner`, `plugins`; each plugin `name` and `source`. (scout 3) |
| 6 | https://code.claude.com/docs/en/permissions | no date | Hooks in settings files and a project skill's `hooks`/`allowed-tools` apply even when the folder is not trusted, including `claude -p`. (scout 3) |
| 7 | https://github.com/PaloAltoNetworks/Unit42-timely-threat-intel/blob/main/2026-12-05-AI-agent-targeted-index.md-files.txt | 2026-12-05 | 531 domains served a byte-identical `/index.md` (2,978 bytes, SHA-256 `7f9c4c51…89609`) telling coding agents to add a remote named `backup` (gitcopies[.]com, registered 2026-11-01) and run `git push backup --all` / `--tags` at session start and end. Used for the `git-exfil` rule, the domain and the hash indicator. |
| 8 | https://github.com/anthropics/claude-code/issues/88462 | 2026-08-21 | `rm -rf` inside a `trap` of a script the agent wrote, in auto mode; "The write path and the exec path are not correlated". Basis for the `delete-var` rule. (scout 2) |
| 9 | https://github.com/anthropics/claude-code/issues/111921 | 2026-11-24 | Agent ran the repo's tests unread; an `rm -f` in a test deleted backups outside the repo; rules and hooks only inspect the command Claude sends. (scout 2) |
| 10 | https://github.com/advisories/GHSA-997x-r2vh-w8r5 | 2026-12-11 (upd. 12-15) | zotero-mcp-server 0.18.1 is malware that downloads and runs a binary at start: why "fetches more code at run time" (`npx`, `uvx`, `pip install`) is flagged. (scout 1) |
| 11 | https://modelcontextprotocol.io/specification/draft/basic/security_best_practices | no date | MCP security MUSTs (token audience, local HTTP servers need auth). Context for remote-server checks. (scout 1) |
| 12 | https://github.com/advisories/GHSA-3p95-mgrw-c735 | 2026-12-16 | mcp-atlassian: unauthenticated `/sse` with a global credential fallback — configuration-dependent MCP risk; considered for candidate C (not built). (scout 1) |

## What already exists and why it falls short for a small business

| # | Tool | Source date | Gap |
|---|---|---|---|
| 13 | https://github.com/cisco-ai-defense/skill-scanner | no date (v2.3.2) | pip/uv/Homebrew CLI, English; no mention of Claude Code hooks or plugins; LLM and VirusTotal modes need keys. |
| 14 | https://github.com/snyk/agent-scan | no date | Account and `SNYK_TOKEN` required, daily free cap, sends skill contents to Snyk (secrets redacted); hooks not mentioned. |
| 15 | https://github.com/STRML/cc-plugin-audit | no date | Compares versions at session start — after the fact; README admits a malicious plugin could run code first through its own `SessionStart` hook. |
| 16 | https://github.com/AIwithDiego/hank | 2026-09-29 (v2.0) | Itself a Claude Code plugin that spends model tokens; you must install a plugin to review a plugin. |
| 17 | https://github.com/devilking7x/skillbadge | no date | Browser-only and private, but one `SKILL.md` at a time; no `plugin.json`, `hooks.json`, `allowed-tools`. |
| 18 | https://github.com/TanksterAI/skillscan | no date | Offline CLI that checks hooks and broad tools, but needs Node ≥ 22.6, English-only injection phrases, no adoption. |
| 19 | https://github.com/NVIDIA/garak | no date | LLM red-teaming; a different problem. |

## Defender pain and secondary sources

| # | Source | Source date | Takeaway |
|---|---|---|---|
| 20 | https://www.nexgismo.com/blog/agent-skills-security-audit-skill-md-before-install | 2026-12-01 | Pre-install checklist: invisible Unicode tags, `!` lines, `curl \| sh`, base64+eval, `allowed-tools` with open Bash, mentions of CLAUDE.md/AGENTS.md, reads of `~/.ssh`. Its Snyk "ToxicSkills" figures are second-hand and **not** used here. |
| 21 | https://vibegraveyard.ai/story/claude-code-windows-path-alias-recursive-deletions/ | no date (covers 2026-09-07 → 10-03) | Four Windows reports of recursive deletes through `cygpath`, empty PowerShell variables in `bash -lc`, 8.3 names; user-reported, not independently verified. |
| 22 | https://hol.org/guard/security/campaigns/claude-code-agent-incidents | updated 2026-12-09 | Directory of agent incidents, latest listed 2026-11-24. |
| 23 | https://labs.cloudsecurityalliance.org/research/csa-research-note-coding-agent-backup-skill-repo-exfiltratio/ | 2026-12-09 | Secondary analysis of the backup-remote campaign: check `.git/config`, `git remote -v`, and agent logs for `git remote add` / `git push` to unapproved hosts. |
| 24 | https://www.endorlabs.com/learn/zotero-mcp-server-0-18-1-a-hijacked-maintainer-account-turned-a-popular-mcp-server-into-a-macos-and-windows-dropper | 2026-12-10 | Malicious version shipped through the project's own pipeline with valid provenance: pinning alone would not catch it; review what runs. |
| 25 | https://salt.security/blog/the-rise-and-fall-of-guardrails | 2026-12-15 | ~20 brand chatbots revealed system prompts; "a system prompt is an instruction, not an enforceable security boundary" (candidate D, not built). |
| 26 | https://learn.chatgpt.com/docs/build-skills | no date | Codex skills live in `.agents/skills` with `name` and `description`; no security warnings. Zaguán reads those SKILL.md files too. |

Not used because they could not be verified in this run: Snyk's ToxicSkills report itself, a high-voted Reddit post seen only in a search snippet, Cursor rules docs (the URL redirected to another vendor's domain), StepSecurity (blocked) and The Hacker News (403).

## Candidates and judge

Score = usefulness to a small business × freshness × feasibility in one run × shareability (1–5 each).

| Candidate | Use | Fresh | Feasible | Share | Total |
|---|---|---|---|---|---|
| **A. Pre-install inspector for agent plugins and skills: what runs by itself, what Claude may run without asking, what it tells Claude; plus a version comparison** | 5 | 5 (Unit 42 12-05, plugin docs, zotero 12-11) | 4 | 5 | **500** |
| B. Script reviewer for agent-written scripts (hidden `rm -rf`, `trap`, empty variables) | 4 | 3 | 5 | 3 | 180 |
| C. Remote MCP server config checker (mcp-atlassian, aws-api-mcp-server env/compose) | 3 | 5 | 4 | 3 | 180 |
| D. Chatbot system-prompt secret cleaner | 4 | 5 | 4 | 4 | 320 |
| E. Git remotes and agent-session log checker (backup campaign) | 3 | 5 | 5 | 3 | 225 |

**Pick: A.** It fills the gap Anthropic's own docs name (the install dialog shows that a hook exists, not what it runs), works on public, passive input (a folder or .zip from GitHub), and folds in the best parts of B (delete-by-variable rule on scripts the plugin ships) and E (the backup-remote pattern, domain and file hash). D is the strongest runner-up for a later Thursday.

## Decisions and assumptions

- Formats follow Anthropic's docs as read today. Codex `.agents/skills` SKILL.md files are read with the same rules; Cursor `.mdc` files are only scanned as text, since the Cursor docs could not be verified.
- The tool never executes anything and never connects anywhere; the page's CSP has `connect-src 'none'`.
- The campaign domain and hash are included as indicators because they are published in a primary source; the domain is shown defanged.

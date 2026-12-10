# Vencido

What does your AI assistant actually start? Paste its MCP configuration and see, server by server, the package it downloads and runs, and whether that package is archived, deprecated, vulnerable, made up or free to change by itself.

En español: pega la configuración MCP de tu asistente (Claude, Cursor, VS Code, Codex) y Vencido te dice qué paquete descarga y ejecuta cada servidor, y cuáles están archivados, obsoletos, con fallos conocidos, inventados o sin versión fija.
Funciona en tu navegador, sin cuenta: tu archivo no sale de tu equipo; la revisión en línea solo envía nombres y versiones de paquetes a npm, PyPI y OSV.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-124/ (add `?lang=es` for Spanish)

## Sample run

`node vencido.js --demo claude --live`: an invented Claude Desktop config with four servers, checked against npm, PyPI and OSV on 2026-12-10. Two are archived reference servers that assistants still install from memory, and one pins a version of `mcp-remote` with a critical advisory.

```
Vencido 1.0.0
Servers: 4 · checked online (5 requests)

>> Something here should change today
   At least one server is archived, deprecated, vulnerable or does not exist.

## github — npm @modelcontextprotocol/server-github (npx)
[FIX]      @modelcontextprotocol/server-github is archived: nobody fixes it any more
           This is one of the original reference servers. npm marks it deprecated ("Archived and unmaintained; no security guarantees. See https://github.com/modelcontextprotocol/servers-archived") and its code lives in an archived repository. It still had 5,266,085 downloads since July 2025 (Glow Labs): AI assistants keep installing it from memory.
           -> Replace it with GitHub's own server (github/github-mcp-server: the hosted https://api.githubcopilot.com/mcp/ or the ghcr.io/github/github-mcp-server image).
[INFO]     @modelcontextprotocol/server-github has no version: it can change by itself
           npx resolves it from the npm registry instead of a version you chose, so the code can change between sessions without any edit to this file (Corelight, via CSA), and a bad release runs with your permissions. The postmark-mcp case went 15 clean versions before a malicious one.
           -> Write the exact version: @modelcontextprotocol/server-github@X.Y.Z. Pinned is not frozen (its dependencies still move), but it stops the package itself from changing.

## postgres — npm @modelcontextprotocol/server-postgres (npx)
[FIX]      @modelcontextprotocol/server-postgres is archived: nobody fixes it any more
           This is one of the original reference servers. npm marks it deprecated ("Archived and unmaintained; no security guarantees. See https://github.com/modelcontextprotocol/servers-archived") and its code lives in an archived repository. It still had 4,312,874 downloads since July 2025 (Glow Labs): AI assistants keep installing it from memory.
           -> Look for the maintained server from the service itself (its docs or the official MCP Registry) and remove this one.
[INFO]     @modelcontextprotocol/server-postgres has no version: it can change by itself
           npx resolves it from the npm registry instead of a version you chose, so the code can change between sessions without any edit to this file (Corelight, via CSA), and a bad release runs with your permissions. The postmark-mcp case went 15 clean versions before a malicious one.
           -> Write the exact version: @modelcontextprotocol/server-postgres@X.Y.Z. Pinned is not frozen (its dependencies still move), but it stops the package itself from changing.

## filesystem — npm @modelcontextprotocol/server-filesystem (npx)
[CHECK]    @modelcontextprotocol/server-filesystem has no version: it can change by itself
           npx resolves it from the npm registry instead of a version you chose, so the code can change between sessions without any edit to this file (Corelight, via CSA), and a bad release runs with your permissions. The postmark-mcp case went 15 clean versions before a malicious one.
           -> Write the exact version: @modelcontextprotocol/server-filesystem@X.Y.Z. Pinned is not frozen (its dependencies still move), but it stops the package itself from changing.
[OK]       @modelcontextprotocol/server-filesystem 2.4.2: no known vulnerabilities in OSV
           That is today's answer from osv.dev, not a guarantee.

## remote — npm mcp-remote@0.1.15 (npx)
[FIX]      mcp-remote 0.1.15 has a critical flaw (CVE-2025-6514)
           GHSA-6xpm-ggf7-wc3p: connecting to an untrusted server can run commands on your computer. Fixed in 0.1.16.
           -> Update to the newest version and pin it (for example mcp-remote@<newest>).
[INFO]     mcp-remote pinned to 0.1.15, newest is 0.18.1
           Pinning is right; just update on purpose now and then, after reading the release notes.

What to do:
1. Replace or remove every server marked FIX, then restart your assistant.
2. Pin each package to the exact version you checked (name@X.Y.Z).
3. Run the live check again after changing the file.
```

A made-up package name, checked online:

```
$ echo "npx -y mcp-server-totally-made-up-xyz" | node vencido.js - --live
[FIX]      mcp-server-totally-made-up-xyz does not exist on npm
           Either the name is misspelled or it was made up (AI assistants invent package names). Anyone can register a missing name and their code would run on your computer the next time this server starts.
           -> Remove this server now, then find the real package name in the provider's docs.
```

## Run it

```
node vencido.js ~/Library/Application\ Support/Claude/claude_desktop_config.json --live
```

Node 18 or later, no install, no dependencies. `--lang es` for Spanish, `--json` for machine output, `-` to read from stdin, `--demo claude|cursor|codex|pinned` to try it. Exit code 1 when something must be fixed, 0 otherwise, 2 for input it cannot read. Without `--live` nothing leaves your computer.

## Who it is for

The owner of a small business, or the person who set up Claude Desktop, Claude Code, Cursor, VS Code or Codex for the team, and added "a GitHub MCP", "a Postgres MCP" or "the Stripe one" because the assistant suggested it. You do not need to know what npm or OSV are: the tool says what to change in plain words.

## Why it exists

- The most-downloaded MCP servers are archived. Glow Labs found AI coding agents installing deprecated reference servers, and that "in 98% of the sessions" the name came from the model's training data; those 12 packages had 17.3 million downloads since July 2025 ([MCPhantom, Nov 2026](https://www.glow.io/blogs/mcphantom-ai-coding-agents-are-installing-vulnerable-deprecated-mcp-servers-from-training-data)). npm itself marks them "Archived and unmaintained; no security guarantees" or "Package no longer supported".
- A server started with `npx -y name` or `uvx name` runs what the registry has, not what you approved. Corelight found that 23 of 35 MCP servers resolve dependencies from a public registry, and one pinned server ran with 15 dependency sets in five weeks; the first malicious MCP server, postmark-mcp, shipped 15 clean versions first ([CSA research note, 15 Nov 2026](https://labs.cloudsecurityalliance.org/research/csa-research-note-mcp-server-dependency-drift-20261115-csa-s/)).
- The MCP spec asks clients to "Show the exact command that will be executed, without truncation" before a local server is set up ([MCP security best practices](https://modelcontextprotocol.io/specification/draft/basic/security_best_practices)). Vencido does that for the config you already have.
- Existing scanners are Python, Rust or Go command-line tools, several connect to or run the servers, and the best-known one needs an account and sends your config to its API (details in [RESEARCH.md](RESEARCH.md)).

## What it checks

**Reads** `mcpServers` (Claude Desktop, Claude Code `.mcp.json` and `~/.claude.json`, Cursor, Windsurf), `servers` (VS Code), `context_servers`, Codex `[mcp_servers.*]` TOML tables and plain launch commands (`claude mcp add … -- npx …` too). JSON comments and trailing commas are fine. Launchers: `npx`, `npm exec`, `pnpm dlx`, `yarn dlx`, `bunx`, `uvx`, `uv tool run`, `pipx run`, `docker`/`podman run`, Windows `cmd /c` and `sh -c` wrappers, `deno run npm:`.

**Offline (always):**
- the 12 reference servers npm marks deprecated, with the notice and a maintained replacement where the vendor publishes one (GitHub, Slack, Brave, Microsoft's browser server); the archived Python reference servers; `@stripe/mcp`;
- `mcp-remote` versions affected by CVE-2025-6514 (critical, fixed in 0.1.16);
- no version, `@latest`, ranges and moving tags (CHECK), exact versions (OK, with the "pinned is not frozen" caveat);
- code run straight from Git or a URL; containers without a fixed version, pinned by tag or by digest, `--privileged`, home-folder, whole-drive and Docker-socket mounts;
- remote servers over plain `http://` to another host; the providers' own hosted addresses;
- keys written in the file are **named, never shown**, with a pointer to [Leashcheck (experiment 093)](../experiment-093/).

**Online (only when you ask):** for every npm or PyPI package, the registry record (deprecation notice, yanked release, a name or version that does not exist, newest version and its date, first publication) and an OSV batch query for the version that would run: the pinned one, or the newest one when nothing is pinned. Requests: one per package plus one to OSV. Nothing else is sent: not the file, not arguments, not environment values, not paths.

## Limitations

- It does not read or run the servers' code. A package that is not archived, not deprecated and clean in OSV can still be malicious or badly written.
- "Clean in OSV" is today's answer for that version, not a guarantee; advisories appear later.
- Pinning the package does not pin its dependencies. The fix for that (a wrapper project with a committed lockfile, as the CSA note recommends) is out of scope.
- Container images are classified by how they are pinned; they are not looked up in a registry or scanned.
- The archived list is curated from npm's own notices on 2026-12-10; the live check catches deprecations added later.
- Python names are normalised (`Some_Server` → `some-server`); other launchers (custom scripts, `go run`, binaries) are shown as "could not tell what this starts".
- Keys in the file are only named; moving them out is Leashcheck's job.

## Files

`vencido.js` (engine + CLI, works in the browser as `window.Vencido`), `index.html` + `app.js` (demo; its Content-Security-Policy allows only `registry.npmjs.org`, `pypi.org` and `api.osv.dev`), `test/vencido.test.js` (20 tests, the live check runs against a fake registry), `RESEARCH.md` (23 sources and the judge).

```
npm test
```

---

Daily Security Lab · Experiment 124 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)

# Saturday OSS — dotenv README: keep `.env` out of Docker images with a command that is not deprecated

dotenv's README answers "How can I prevent committing my `.env` file to a Docker build?" with a dead link and a deprecated command. This contribution updates both.

En español: el README de dotenv explica cómo evitar que el archivo `.env`, donde van las claves, termine dentro de una imagen Docker. El enlace daba error 404 y el comando estaba obsoleto. Esta contribución corrige los dos.

**Pull request:** https://github.com/motdotla/dotenv/pull/1107 (against `master`, opened 2026-12-26)

## The problem
- The link `https://dotenvx.com/docs/features/prebuild` returns 404.
- The sample Dockerfile runs `dotenvx prebuild`. Dotenvx deprecated it in 2.29.0 (2026-09-21) in favor of `dotenvx protect --docker`, and the current release prints a warning on every build.

The old command still does its check, so nobody was left unprotected by the README. The problem is that the reader gets no documentation and a warning about a command with an announced replacement.

## The fix
```diff
-Use the [docker prebuild hook](https://dotenvx.com/docs/features/prebuild?...).
+Use [`dotenvx protect --docker`](https://dotenvx.com/docs/cli/protect/?...).
-RUN dotenvx prebuild
+RUN dotenvx protect --docker
```
1 file, +2 −2. Full diff in [`change.patch`](change.patch), PR text in [`pr-body.md`](pr-body.md), which declares the AI assistance.

## Verification
Run with the published `@dotenvx/dotenvx` 2.38.2, in a folder with a plaintext `.env`:
```
$ dotenvx prebuild
⚠ [DEPRECATED] dotenvx prebuild. fix: run [dotenvx protect --docker]
☠ .env not encrypted/dockerignored. fix: [dotenvx encrypt -f .env] or [dotenvx gitignore --pattern .env]
exit 1

$ dotenvx protect --docker
☠ .env not encrypted/dockerignored. fix: [dotenvx encrypt -f .env] or [dotenvx gitignore --pattern .env]
exit 1

# with .env listed in .dockerignore
$ dotenvx protect --docker
▣ encrypted/dockerignored (1)
exit 0
```
Full log in [`test-log.txt`](test-log.txt).

## If you run your own site with Docker
Two lines are enough to start: put `.env` and `.env.*` in your `.dockerignore`, and pass the values when the container starts, not when the image is built. Anyone who can download an image can read the files inside it.

## Also found: undici
Ten links in the undici README and docs home point to anchors that do not exist. The fix is ready in [`undici-anchors.patch`](undici-anchors.patch) but was **not** sent: the Node.js project does not accept pull requests opened by automated tooling without prior approval. Details in [`CONTRIBUTION.md`](CONTRIBUTION.md).

## Limitations
A two-line documentation change; the maintainer may prefer other wording or decline it. No real `docker build` was run (Docker is not installed on the machine used). This folder records what was sent, not the outcome.

---
Daily Security Lab · Experiment 138 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)

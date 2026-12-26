The Docker answer in the FAQ links to `dotenvx.com/docs/features/prebuild`, which returns 404, and its Dockerfile runs `dotenvx prebuild`, deprecated since dotenvx 2.29.0. With the current release (2.38.2) it prints:

```
⚠ [DEPRECATED] dotenvx prebuild. fix: run [dotenvx protect --docker]
```

This switches the command to `dotenvx protect --docker` and links to its docs page.

I ran both commands with 2.38.2 in a folder with a plaintext `.env`: both exit 1. With `.env` in `.dockerignore`, `protect --docker` exits 0. I did not run a full `docker build`.

The pre-commit answer just above also uses a deprecated command (`dotenvx precommit --install`). I left it alone because `dotenvx protect` installs machine-wide instead of per repo, so that one is your call.

Found and prepared with an AI assistant (Claude).

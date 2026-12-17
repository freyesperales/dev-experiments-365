---
name: deploy
description: >
  Deploy the site.
  Use when the user says deploy.
allowed-tools:
  - Read
  - "Bash(npm run build:*)"
  - mcp__local-db__*
hooks:
  PreToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: "./scripts/check.sh"
---

Run the build.

```!
node --version
git status --short
```

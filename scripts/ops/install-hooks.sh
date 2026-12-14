#!/usr/bin/env bash
# install-hooks.sh — Idempotently configures local Git hooks and DSH PreToolUse guard
# for omnimux-influencer-app without dirtying the tracked working tree.

set -euo pipefail

COMMON_GIT="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
if [ -z "${COMMON_GIT}" ] || [ "$(basename "${COMMON_GIT}")" != ".git" ]; then
  echo "install-hooks.sh: not inside a git repository" >&2
  exit 2
fi
ROOT="$(cd "$(dirname "${COMMON_GIT}")" && pwd -P)"

chmod +x \
  "${ROOT}/.githooks/pre-commit" \
  "${ROOT}/.githooks/pre-push" \
  "${ROOT}/scripts/ops/worktree.sh" \
  "${ROOT}/scripts/ops/guard-worktree.mjs" \
  "${ROOT}/scripts/ops/install-hooks.sh"

git -C "${ROOT}" config core.hooksPath .githooks

EXCLUDE_FILE="${COMMON_GIT}/info/exclude"
mkdir -p "$(dirname "${EXCLUDE_FILE}")"
touch "${EXCLUDE_FILE}"
for pattern in '/.dsh/' '/.claude/'; do
  if ! grep -Fqx "${pattern}" "${EXCLUDE_FILE}" 2>/dev/null; then
    printf '%s\n' "${pattern}" >> "${EXCLUDE_FILE}"
  fi
done

mkdir -p "${ROOT}/.dsh"
cat > "${ROOT}/.dsh/hooks.local.json" <<EOF
{
  "PreToolUse": [
    {
      "matcher": "bash|edit|write",
      "hooks": [
        {
          "type": "command",
          "command": "node ${ROOT}/scripts/ops/guard-worktree.mjs",
          "timeout": 15,
          "statusMessage": "Starmiro 主目录写保护与 worktree 守卫（guard-worktree.mjs）"
        }
      ]
    }
  ]
}
EOF

echo "Configured local repository guards:"
echo "  Git hooksPath:    $(git -C "${ROOT}" config --get core.hooksPath)"
echo "  Antigravity hook: .agents/hooks.json"
echo "  DSH local hook:   .dsh/hooks.local.json (ignored via .git/info/exclude)"

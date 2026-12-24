#!/usr/bin/env bash
# worktree.sh — Full-lifecycle Git worktree automation for omnimux-influencer-app.
# Compatible with macOS /bin/bash 3.2 and Linux bash.
#
# Subcommands:
#   worktree.sh new <task> [base] [--type feat|fix|chore|docs|refactor] [--install]
#   worktree.sh list
#   worktree.sh audit
#   worktree.sh sync
#   worktree.sh merge <task> [--pr <num>] [--method squash|merge|rebase] [--skip-checks] [--keep-worktree]
#   worktree.sh ship <task> --pr <num> [--keep-worktree]
#   worktree.sh rescue-primary [--task <name>] [--no-sync]
#   worktree.sh remove <task> [--discard] [--abandon] [--pr <num>]
#   worktree.sh prune
#   worktree.sh clean
#   worktree.sh stale

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd -P)"
COMMON_GIT="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
if [ -z "${COMMON_GIT}" ] || [ "$(basename "${COMMON_GIT}")" != ".git" ]; then
  echo "worktree.sh: not inside a git work tree" >&2
  exit 2
fi
ROOT="$(cd "$(dirname "${COMMON_GIT}")" && pwd -P)"

WT_DIR="${ROOT}/.worktrees"
MAIN="${OMNIMUX_MAIN_BRANCH:-main}"
UPSTREAM="${OMNIMUX_UPSTREAM_REMOTE:-origin}"
GH_BIN="${OMNIMUX_GH_BIN:-gh}"
TASK_RE='^[a-z0-9][a-z0-9-]*$'

die() { echo "worktree.sh: $*" >&2; exit 1; }
say() { echo "==> $*"; }

is_managed_branch() {
  case "${1:-}" in
    feat/* | fix/* | chore/* | docs/* | refactor/*) return 0 ;;
    *) return 1 ;;
  esac
}

validate_branch_type() {
  case "${1:-}" in
    feat | fix | chore | docs | refactor) return 0 ;;
    *) die "invalid --type '${1:-}' (expected feat|fix|chore|docs|refactor)" ;;
  esac
}

validate_merge_method() {
  case "${1:-}" in
    squash | merge | rebase) return 0 ;;
    *) die "invalid --method '${1:-}' (expected squash|merge|rebase)" ;;
  esac
}

validate_task() {
  local task="${1:-}"
  if [ -z "${task}" ]; then
    die "missing <task> (kebab-case, e.g. live-save-photos)"
  fi
  case "${task}" in
    main | master | origin | origin/main | upstream | upstream/main | feat | fix | chore | docs | refactor | merge | .git | .worktrees)
      die "reserved name: ${task}"
      ;;
  esac
  if ! printf '%s' "${task}" | grep -Eq "${TASK_RE}"; then
    die "task must be ASCII kebab-case (^[a-z0-9][a-z0-9-]*$): ${task}"
  fi
  if [ "${#task}" -gt 60 ]; then
    die "task too long (max 60 chars): ${task}"
  fi
}

hash_file() {
  local file="$1"
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}'
  else
    node -e '
      const { createHash } = require("node:crypto");
      const { readFileSync } = require("node:fs");
      process.stdout.write(createHash("sha256").update(readFileSync(process.argv[1])).digest("hex"));
    ' "$file"
  fi
}

hash_string() {
  if command -v shasum >/dev/null 2>&1; then
    printf '%s' "$1" | shasum -a 256 | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    printf '%s' "$1" | sha256sum | awk '{print $1}'
  else
    node -e '
      const { createHash } = require("node:crypto");
      process.stdout.write(createHash("sha256").update(process.argv[1]).digest("hex"));
    ' "$1"
  fi
}

pr_view_tsv() {
  local pr_number="$1"
  local jq_expr='[.state, .headRefName, .headRefOid, .baseRefName, (.mergeCommit.oid // "")] | @tsv'
  if [ -n "${OMNIMUX_PR_REPO:-}" ]; then
    (cd "${ROOT}" && "${GH_BIN}" pr view "${pr_number}" --repo "${OMNIMUX_PR_REPO}" --json state,headRefName,headRefOid,baseRefName,mergeCommit -q "${jq_expr}")
  else
    (cd "${ROOT}" && "${GH_BIN}" pr view "${pr_number}" --json state,headRefName,headRefOid,baseRefName,mergeCommit -q "${jq_expr}")
  fi
}

pr_find_open_for_branch() {
  local branch="$1"
  if [ -n "${OMNIMUX_PR_REPO:-}" ]; then
    (cd "${ROOT}" && "${GH_BIN}" pr list --repo "${OMNIMUX_PR_REPO}" --head "${branch}" --base "${MAIN}" --state open --json number -q '.[0].number // ""')
  else
    (cd "${ROOT}" && "${GH_BIN}" pr list --head "${branch}" --base "${MAIN}" --state open --json number -q '.[0].number // ""')
  fi
}

resolve_worktree_branch() {
  local wt="$1"
  local fallback_task="${2:-}"
  local br
  br="$(git -C "${wt}" symbolic-ref --short HEAD 2>/dev/null || true)"
  if [ -n "${br}" ]; then
    printf '%s\n' "${br}"
  elif [ -n "${fallback_task}" ]; then
    printf 'feat/%s\n' "${fallback_task}"
  fi
}

primary_untracked_lines() {
  git -C "${ROOT}" ls-files --others --exclude-standard -- . ':!.worktrees' ':!.worktrees/*' 2>/dev/null || true
}

primary_is_clean() {
  if [ -n "$(git -C "${ROOT}" diff --name-only 2>/dev/null)" ] || \
     [ -n "$(git -C "${ROOT}" diff --cached --name-only 2>/dev/null)" ] || \
     [ -n "$(primary_untracked_lines)" ]; then
    return 1
  fi
  return 0
}

require_clean_primary_on_main() {
  local primary_branch
  primary_branch="$(git -C "${ROOT}" symbolic-ref --short HEAD 2>/dev/null || true)"
  if [ "${primary_branch}" != "${MAIN}" ]; then
    die "primary checkout is not on ${MAIN}; got: ${primary_branch:-detached}"
  fi
  if ! primary_is_clean; then
    {
      git -C "${ROOT}" diff --name-only
      git -C "${ROOT}" diff --cached --name-only
      primary_untracked_lines
    } | sed 's/^/    /' >&2 || true
    die "primary checkout is not clean (paths above); run: ./scripts/ops/worktree.sh rescue-primary"
  fi
}

print_wt() {
  local wt="$1" branch="$2" rel dirty
  case "${wt}" in
    "${ROOT}") rel="(primary)" ;;
    "${ROOT}"/*) rel="${wt#${ROOT}/}" ;;
    *) rel="${wt}" ;;
  esac
  dirty="$(git -C "${wt}" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
  printf '  %-52s %-34s dirty:%s\n' "${rel}" "${branch}" "${dirty}"
}

cleanup_worktree_processes() {
  local wt="$1"
  if [ -f "${SCRIPT_DIR}/sim-verify.mjs" ] && command -v node >/dev/null 2>&1; then
    say "cleaning simulator/Metro processes bound to ${wt#${ROOT}/}..."
    node "${SCRIPT_DIR}/sim-verify.mjs" down --worktree "${wt}"
  fi
}

cleanup_worktree_derived_data() {
  local wt="$1"
  if [ -f "${SCRIPT_DIR}/sim-verify.mjs" ] && command -v node >/dev/null 2>&1; then
    say "pruning Xcode DerivedData bound to ${wt#${ROOT}/}..."
    node "${SCRIPT_DIR}/sim-verify.mjs" prune-derived-data --worktree "${wt}"
  fi
}

cmd_new() {
  local task="${1:-}"
  shift || true
  local base=""
  local btype="feat"
  local do_install=0

  validate_task "${task}"
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --type)
        shift || true
        [ "$#" -gt 0 ] || die "--type requires a value"
        btype="$1"
        ;;
      --type=*)
        btype="${1#--type=}"
        ;;
      --install)
        do_install=1
        ;;
      -*)
        die "unknown flag for new: $1"
        ;;
      *)
        if [ -n "${base}" ]; then
          die "unexpected extra argument: $1"
        fi
        base="$1"
        ;;
    esac
    shift || true
  done

  validate_branch_type "${btype}"
  [ -n "${base}" ] || base="${UPSTREAM}/${MAIN}"
  local branch="${btype}/${task}"
  local wt="${WT_DIR}/${task}"

  [ -e "${wt}" ] && die "worktree already exists: ${wt#${ROOT}/}"
  if git -C "${ROOT}" show-ref --verify --quiet "refs/heads/${branch}"; then
    die "branch already exists: ${branch}"
  fi

  say "fetch ${UPSTREAM} (latest base per contract)"
  git -C "${ROOT}" fetch "${UPSTREAM}" --prune || die "git fetch ${UPSTREAM} failed"

  if ! git -C "${ROOT}" rev-parse --verify --quiet "${base}^{commit}" >/dev/null; then
    die "unknown base ref: ${base}"
  fi

  mkdir -p "${WT_DIR}"
  say "git worktree add -b ${branch} .worktrees/${task} ${base}"
  git -C "${ROOT}" worktree add -b "${branch}" "${wt}" "${base}" || die "git worktree add failed"

  if [ "${do_install}" -eq 1 ]; then
    command -v bun >/dev/null 2>&1 || die "bun is required for --install"
    say "installing dependencies in .worktrees/${task}..."
    (cd "${wt}" && bun install --frozen-lockfile) || die "bun install --frozen-lockfile failed"
  fi

  echo "    path:   ${wt#${ROOT}/}"
  echo "    branch: ${branch}"
  echo "    base:   ${base}"
  echo "    next:   cd ${wt#${ROOT}/}"
  if [ "${do_install}" -eq 0 ]; then
    echo "            bun install --frozen-lockfile   # keep node_modules local to the worktree (symlinks break expo-router/Metro)"
  fi
  echo "            bun run typecheck && bun run lint && bun test && bun run test:ops"
  echo "            git add -A && git commit -m \"${btype}: ...\" && git push -u ${UPSTREAM} ${branch}"
  echo "            gh pr create --base ${MAIN} --head ${branch}"
  echo "            ./scripts/ops/worktree.sh merge ${task}"
}

cmd_list() {
  echo "worktrees (contract: <repo>/.worktrees/<task>, removed after merge/abandon):"
  echo
  local wt="" branch=""
  while IFS= read -r line; do
    case "${line}" in
      worktree*)
        if [ -n "${wt}" ]; then print_wt "${wt}" "${branch}"; fi
        wt="${line#worktree }"
        branch=""
        ;;
      branch*)
        branch="${line#branch refs/heads/}"
        ;;
      detached)
        branch="(detached)"
        ;;
    esac
  done < <(git -C "${ROOT}" worktree list --porcelain)
  if [ -n "${wt}" ]; then print_wt "${wt}" "${branch}"; fi
}

cmd_audit() {
  git -C "${ROOT}" fetch "${UPSTREAM}" --prune >/dev/null 2>&1 || true
  local has_upstream_main=0
  if git -C "${ROOT}" rev-parse --verify --quiet "${UPSTREAM}/${MAIN}^{commit}" >/dev/null 2>&1; then
    has_upstream_main=1
  fi
  echo "worktree audit (read-only):"
  local wt="" branch="" count=0
  audit_one() {
    local cur_wt="$1" cur_branch="$2"
    [ "${cur_wt}" = "${ROOT}" ] && return 0
    count=$((count + 1))
    local dirty merge_state cleanable
    dirty="$(git -C "${cur_wt}" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
    if [ -z "${cur_branch}" ] || [ "${cur_branch}" = "(detached)" ]; then
      merge_state="detached"
    elif [ "${has_upstream_main}" -eq 1 ] && git -C "${ROOT}" merge-base --is-ancestor "${cur_branch}" "${UPSTREAM}/${MAIN}" 2>/dev/null; then
      merge_state="merged"
    else
      merge_state="unmerged"
    fi
    if [ "${merge_state}" = "merged" ] && [ "${dirty}" -eq 0 ] && is_managed_branch "${cur_branch}"; then
      cleanable="cleanable"
    else
      cleanable="retain"
    fi
    printf '  %-44s %-34s dirty:%-3s %-10s %s\n' "${cur_wt#${ROOT}/}" "${cur_branch:-unknown}" "${dirty}" "${merge_state}" "${cleanable}"
  }

  while IFS= read -r line; do
    case "${line}" in
      worktree*)
        if [ -n "${wt}" ]; then audit_one "${wt}" "${branch}"; fi
        wt="${line#worktree }"
        branch=""
        ;;
      branch*)
        branch="${line#branch refs/heads/}"
        ;;
      detached)
        branch="(detached)"
        ;;
    esac
  done < <(git -C "${ROOT}" worktree list --porcelain)
  if [ -n "${wt}" ]; then audit_one "${wt}" "${branch}"; fi
  if [ "${count}" -eq 0 ]; then
    echo "  (no linked worktrees)"
  fi
}

cmd_sync() {
  require_clean_primary_on_main
  say "fetching ${UPSTREAM} and fast-forwarding primary ${MAIN}..."
  git -C "${ROOT}" fetch "${UPSTREAM}" --prune || die "git fetch ${UPSTREAM} failed"
  git -C "${ROOT}" pull --ff-only "${UPSTREAM}" "${MAIN}" || die "git pull --ff-only ${UPSTREAM} ${MAIN} failed"
  say "synced: ${MAIN} is now at $(git -C "${ROOT}" rev-parse --short HEAD)"
}

cmd_merge() {
  local task="${1:-}"
  shift || true
  local pr_number=""
  local method="squash"
  local skip_checks=0
  local keep_worktree=0

  validate_task "${task}"
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --pr)
        shift || true
        pr_number="${1:-}"
        ;;
      --pr=*)
        pr_number="${1#--pr=}"
        ;;
      --method)
        shift || true
        method="${1:-}"
        ;;
      --method=*)
        method="${1#--method=}"
        ;;
      --skip-checks)
        skip_checks=1
        ;;
      --keep-worktree)
        keep_worktree=1
        ;;
      *)
        die "unknown flag for merge: $1"
        ;;
    esac
    shift || true
  done

  validate_merge_method "${method}"
  command -v "${GH_BIN}" >/dev/null 2>&1 || die "${GH_BIN} is required for merge"

  local wt="${WT_DIR}/${task}"
  [ -d "${wt}" ] || die "no worktree for task: ${task} (expected ${wt#${ROOT}/})"

  local branch
  branch="$(git -C "${wt}" symbolic-ref --short HEAD 2>/dev/null || true)"
  [ -n "${branch}" ] || die "worktree ${task} is in detached HEAD state; cannot merge"
  is_managed_branch "${branch}" || die "branch '${branch}' is not a managed feat/fix/chore/docs/refactor branch"

  if [ -n "$(git -C "${wt}" status --porcelain 2>/dev/null)" ]; then
    die "worktree ${wt#${ROOT}/} has uncommitted changes; commit them before merging"
  fi

  local local_head
  local_head="$(git -C "${wt}" rev-parse HEAD)"

  require_clean_primary_on_main

  say "fetching ${UPSTREAM}..."
  git -C "${ROOT}" fetch "${UPSTREAM}" --prune || die "git fetch ${UPSTREAM} failed"

  if [ -z "${pr_number}" ]; then
    pr_number="$(pr_find_open_for_branch "${branch}")"
    if [ -z "${pr_number}" ]; then
      die "no open PR found for branch '${branch}' -> ${MAIN}; run git push -u ${UPSTREAM} ${branch} and gh pr create first"
    fi
  fi
  if ! printf '%s' "${pr_number}" | grep -Eq '^[0-9]+$'; then
    die "invalid PR number: ${pr_number}"
  fi

  local pr_info pr_state pr_branch pr_head pr_base pr_merge
  pr_info="$(pr_view_tsv "${pr_number}")" || die "cannot read PR #${pr_number}"
  IFS=$'\t' read -r pr_state pr_branch pr_head pr_base pr_merge <<< "${pr_info}"

  if [ "${pr_state}" = "MERGED" ]; then
    say "PR #${pr_number} is already MERGED; continuing with ship closeout..."
    if [ "${keep_worktree}" -eq 1 ]; then
      cmd_ship "${task}" --pr "${pr_number}" --keep-worktree
    else
      cmd_ship "${task}" --pr "${pr_number}"
    fi
    return 0
  fi

  [ "${pr_state}" = "OPEN" ] || die "PR #${pr_number} state is [${pr_state}], expected OPEN or MERGED"
  if [ "${pr_branch}" != "${branch}" ] || [ "${pr_head}" != "${local_head}" ] || [ "${pr_base}" != "${MAIN}" ]; then
    die "PR #${pr_number} (${pr_branch}@${pr_head} -> ${pr_base}) does not match pushed worktree (${branch}@${local_head} -> ${MAIN}); push latest commit first"
  fi

  say "checking conflict-free mergeability against ${UPSTREAM}/${MAIN}..."
  local tree_oid=""
  tree_oid="$(git -C "${ROOT}" merge-tree --write-tree "${UPSTREAM}/${MAIN}" "${local_head}" 2>/dev/null | head -n 1 || true)"
  if ! printf '%s' "${tree_oid}" | grep -Eq '^[0-9a-f]{40}$'; then
    die "DIRTY: conflicts with ${UPSTREAM}/${MAIN}; rebase ${branch} onto ${UPSTREAM}/${MAIN} before merging"
  fi

  if [ "${skip_checks}" -eq 0 ]; then
    say "waiting for required checks on PR #${pr_number} (${local_head})..."
    local -a wait_args=("${SCRIPT_DIR}/pr-wait.mjs" --pr "${pr_number}" --until checks --required --head "${local_head}")
    if [ -n "${OMNIMUX_PR_REPO:-}" ]; then
      wait_args+=(--repo "${OMNIMUX_PR_REPO}")
    fi
    node "${wait_args[@]}" || die "required checks failed or timed out for PR #${pr_number}"
  fi

  say "merging PR #${pr_number} via --${method} (head ${local_head})..."
  local -a merge_args=(pr merge "${pr_number}" "--${method}" --match-head-commit "${local_head}")
  if [ -n "${OMNIMUX_PR_REPO:-}" ]; then
    merge_args+=(--repo "${OMNIMUX_PR_REPO}")
  fi
  (cd "${ROOT}" && "${GH_BIN}" "${merge_args[@]}") || die "gh pr merge failed for PR #${pr_number}"

  say "fetching ${UPSTREAM} after PR #${pr_number} merge..."
  git -C "${ROOT}" fetch "${UPSTREAM}" --prune || die "git fetch ${UPSTREAM} failed after merge"

  if [ "${keep_worktree}" -eq 1 ]; then
    cmd_ship "${task}" --pr "${pr_number}" --keep-worktree
  else
    cmd_ship "${task}" --pr "${pr_number}"
  fi
}

cmd_ship() {
  local task="${1:-}"
  shift || true
  local pr_number=""
  local keep_worktree=0

  validate_task "${task}"
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --pr)
        shift || true
        pr_number="${1:-}"
        ;;
      --pr=*)
        pr_number="${1#--pr=}"
        ;;
      --keep-worktree)
        keep_worktree=1
        ;;
      *)
        die "unknown flag for ship: $1"
        ;;
    esac
    shift || true
  done

  if ! printf '%s' "${pr_number}" | grep -Eq '^[0-9]+$'; then
    die "ship requires --pr <merged-pr-number>; merge via PR first (or run: ./scripts/ops/worktree.sh merge ${task})"
  fi
  command -v "${GH_BIN}" >/dev/null 2>&1 || die "${GH_BIN} is required to verify merged PR #${pr_number}"

  local wt="${WT_DIR}/${task}"
  [ -d "${wt}" ] || die "no worktree for task: ${task} (expected ${wt#${ROOT}/})"

  local branch
  branch="$(git -C "${wt}" symbolic-ref --short HEAD 2>/dev/null || true)"
  [ -n "${branch}" ] || die "worktree ${task} is in detached HEAD state; cannot ship"

  if [ -n "$(git -C "${wt}" status --porcelain 2>/dev/null)" ]; then
    die "worktree ${wt#${ROOT}/} has uncommitted changes; commit or clean them before ship"
  fi

  require_clean_primary_on_main

  say "verifying GitHub PR #${pr_number} merge state and task revision..."
  local pr_info pr_state pr_branch pr_head pr_base pr_merge
  pr_info="$(pr_view_tsv "${pr_number}")" || die "cannot read PR #${pr_number}"
  IFS=$'\t' read -r pr_state pr_branch pr_head pr_base pr_merge <<< "${pr_info}"

  [ "${pr_state}" = "MERGED" ] || die "PR #${pr_number} state is [${pr_state}], expected MERGED"
  local local_head
  local_head="$(git -C "${wt}" rev-parse HEAD)"
  if [ "${pr_branch}" != "${branch}" ] || [ "${pr_head}" != "${local_head}" ] || [ "${pr_base}" != "${MAIN}" ]; then
    die "PR #${pr_number} (${pr_branch}@${pr_head} -> ${pr_base}) does not match local worktree (${branch}@${local_head} -> ${MAIN})"
  fi
  if ! printf '%s' "${pr_merge}" | grep -Eq '^[0-9a-f]{40}$'; then
    die "PR #${pr_number} has no valid mergeCommit OID"
  fi

  say "syncing primary ${MAIN} with ${UPSTREAM}/${MAIN}..."
  git -C "${ROOT}" pull --ff-only "${UPSTREAM}" "${MAIN}" || die "git pull --ff-only ${UPSTREAM} ${MAIN} failed"
  git -C "${ROOT}" merge-base --is-ancestor "${pr_merge}" "${UPSTREAM}/${MAIN}" \
    || die "merge commit ${pr_merge} of PR #${pr_number} is not an ancestor of ${UPSTREAM}/${MAIN}"

  if [ "${keep_worktree}" -eq 1 ]; then
    say "done: PR #${pr_number} MERGED (${pr_merge}); primary ${MAIN} synced; worktree kept at ${wt#${ROOT}/}"
    return 0
  fi

  cleanup_worktree_processes "${wt}" || die "failed to stop simulator/Metro processes for ${wt#${ROOT}/}; inspect with: bun run sim:status"
  cleanup_worktree_derived_data "${wt}" || die "failed to prune Xcode DerivedData for ${wt#${ROOT}/}"
  say "removing clean merged worktree ${wt#${ROOT}/} and branch ${branch}..."
  # Worktree cleanliness and merged PR identity were strictly verified above; --force also clears gitignored node_modules/.expo inside the worktree.
  git -C "${ROOT}" worktree remove --force "${wt}" || die "git worktree remove failed"
  if git -C "${ROOT}" show-ref --verify --quiet "refs/heads/${branch}"; then
    git -C "${ROOT}" branch -D "${branch}" >/dev/null 2>&1 || true
  fi
  git -C "${ROOT}" worktree prune
  say "done: PR #${pr_number} MERGED, ${MAIN} synced, ${wt#${ROOT}/} cleaned"
}

cmd_stale() {
  git -C "${ROOT}" fetch "${UPSTREAM}" --prune >/dev/null 2>&1 || true
  local now self
  now="$(date +%s)"
  self="$(git rev-parse --show-toplevel 2>/dev/null || true)"
  local orphans=0 merged_idle=0
  local -a lines=()
  while IFS= read -r wt; do
    [ -n "${wt}" ] || continue
    [ "${wt}" = "${ROOT}" ] && continue
    local branch state idle last counts=1
    branch="$(git -C "${wt}" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
    last="$(git -C "${wt}" log -1 --format=%ct 2>/dev/null || echo 0)"
    idle=$(( (now - last) / 86400 ))
    [ "${wt}" = "${self}" ] && counts=0
    if git -C "${ROOT}" merge-base --is-ancestor "${branch}" "${UPSTREAM}/${MAIN}" 2>/dev/null; then
      state="merged"; [ "${counts}" = 1 ] && merged_idle=$((merged_idle + 1))
    elif git -C "${ROOT}" rev-parse --verify --quiet "${UPSTREAM}/${branch}" >/dev/null 2>&1; then
      state="pushed-unmerged"; [ "${counts}" = 1 ] && orphans=$((orphans + 1))
    else
      state="local-only"; [ "${counts}" = 1 ] && orphans=$((orphans + 1))
    fi
    [ "${wt}" = "${self}" ] && state="${state} (current)"
    lines+=("$(printf '  %-50s %-15s idle %3sd  %s' "${wt#${ROOT}/}" "${state}" "${idle}" "${branch}")")
  done < <(git -C "${ROOT}" worktree list --porcelain | awk '/^worktree /{print $2}')
  local stashes
  stashes="$(git -C "${ROOT}" stash list | wc -l | tr -d ' ')"
  echo "worktree hygiene:"
  if [ "${#lines[@]}" -eq 0 ]; then
    echo "  (no linked worktrees)"
  else
    printf '%s\n' "${lines[@]}"
  fi
  echo "  stashes: ${stashes}"
  echo
  if [ "${orphans}" -gt 0 ]; then
    echo "  ${orphans} worktree(s) still hold unmerged branches; once merged (PR) or abandoned,"
    echo "  reclaim them with: ./scripts/ops/worktree.sh remove <task> [--abandon]"
  fi
  if [ "${merged_idle}" -gt 0 ]; then
    echo "  ${merged_idle} merged worktree(s) can be swept with: ./scripts/ops/worktree.sh clean"
  fi
  return 0
}

cmd_remove() {
  local task="${1:-}"
  shift || true
  local discard=0 abandon=0 pr_number="" flags=""

  validate_task "${task}"
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --discard) discard=1 ;;
      --abandon) abandon=1 ;;
      --force) discard=1; abandon=1 ;;
      --pr)
        shift || true
        pr_number="${1:-}"
        ;;
      --pr=*)
        pr_number="${1#--pr=}"
        ;;
      *)
        die "unknown flag: $1 (use --discard, --abandon, --pr <num>)"
        ;;
    esac
    shift || true
  done

  local wt="${WT_DIR}/${task}"
  [ -d "${wt}" ] || die "no worktree for task: ${task} (expected ${wt#${ROOT}/})"

  local branch
  branch="$(resolve_worktree_branch "${wt}" "${task}")"

  if [ -n "$(git -C "${wt}" status --porcelain 2>/dev/null)" ]; then
    if [ "${discard}" -eq 1 ]; then
      say "discarding uncommitted changes in ${wt#${ROOT}/}"
    else
      die "worktree ${wt#${ROOT}/} has uncommitted changes; commit/stash them or rerun with --discard"
    fi
  fi

  git -C "${ROOT}" fetch "${UPSTREAM}" --prune >/dev/null 2>&1 || true
  local is_merged=0
  if [ -n "${branch}" ] && git -C "${ROOT}" rev-parse --verify --quiet "${UPSTREAM}/${MAIN}" >/dev/null 2>&1; then
    if git -C "${ROOT}" merge-base --is-ancestor "${branch}" "${UPSTREAM}/${MAIN}" 2>/dev/null; then
      is_merged=1
    fi
  fi

  if [ "${is_merged}" -eq 0 ] && [ -n "${pr_number}" ]; then
    if ! printf '%s' "${pr_number}" | grep -Eq '^[0-9]+$'; then
      die "invalid --pr value: ${pr_number}"
    fi
    local pr_info pr_state pr_branch pr_head pr_base pr_merge local_head
    pr_info="$(pr_view_tsv "${pr_number}")" || die "cannot read PR #${pr_number}"
    IFS=$'\t' read -r pr_state pr_branch pr_head pr_base pr_merge <<< "${pr_info}"
    local_head="$(git -C "${wt}" rev-parse HEAD 2>/dev/null || true)"
    if [ "${pr_state}" = "MERGED" ] && [ "${pr_branch}" = "${branch}" ] && [ "${pr_base}" = "${MAIN}" ]; then
      if [ "${pr_head}" != "${local_head}" ]; then
        if [ "${abandon}" -eq 0 ]; then
          die "PR #${pr_number} head (${pr_head}) differs from local worktree HEAD (${local_head}); rerun with --abandon to force removal"
        fi
      else
        is_merged=1
      fi
    fi
  fi

  if [ "${is_merged}" -eq 0 ]; then
    if [ "${abandon}" -eq 1 ]; then
      say "branch ${branch:-detached} not merged into ${UPSTREAM}/${MAIN}; removing as abandoned"
    else
      die "branch ${branch:-detached} not merged into ${UPSTREAM}/${MAIN}; rerun with --abandon to abandon, or ship --pr <num>"
    fi
  fi

  cleanup_worktree_processes "${wt}" || die "failed to stop simulator/Metro processes for ${wt#${ROOT}/}; inspect with: bun run sim:status"
  cleanup_worktree_derived_data "${wt}" || die "failed to prune Xcode DerivedData for ${wt#${ROOT}/}"
  [ "${discard}" -eq 1 ] && flags="--force"
  say "git worktree remove ${flags} .worktrees/${task}"
  git -C "${ROOT}" worktree remove ${flags} "${wt}" || die "git worktree remove failed"

  if [ -n "${branch}" ] && git -C "${ROOT}" show-ref --verify --quiet "refs/heads/${branch}"; then
    if [ "${abandon}" -eq 1 ] || [ -n "${pr_number}" ]; then
      git -C "${ROOT}" branch -D "${branch}" 2>/dev/null || true
    else
      git -C "${ROOT}" branch -d "${branch}" 2>/dev/null || echo "    note: branch ${branch} kept" >&2
    fi
  fi
  git -C "${ROOT}" worktree prune
  say "done: .worktrees/${task} removed"
}

cmd_prune() {
  say "git worktree prune"
  git -C "${ROOT}" worktree prune
  echo
  echo "local managed branches merged into ${UPSTREAM}/${MAIN} (safe to delete):"
  if git -C "${ROOT}" rev-parse --verify --quiet "${UPSTREAM}/${MAIN}" >/dev/null 2>&1; then
    while IFS= read -r b; do
      [ -n "${b}" ] || continue
      if is_managed_branch "${b}"; then
        printf '  - %s\n' "${b}"
      fi
    done < <(git -C "${ROOT}" for-each-ref --merged="${UPSTREAM}/${MAIN}" --format='%(refname:short)' refs/heads)
  else
    echo "  (${UPSTREAM}/${MAIN} unknown; run: git fetch ${UPSTREAM})"
  fi
  echo
  echo "active worktrees:"
  git -C "${ROOT}" worktree list
}

clean_one() {
  local wt="$1" branch="$2" rel
  if [ "${wt}" = "${ROOT}" ]; then
    return 0
  fi
  rel="${wt#${ROOT}/}"
  if ! is_managed_branch "${branch}"; then
    say "skip ${rel}: not on a managed branch (${branch:-detached})"
    skipped=$((skipped + 1))
    return 0
  fi
  if ! printf '%s\n' "${merged}" | grep -Fqx "${branch}"; then
    say "skip ${rel}: ${branch} not merged into ${UPSTREAM}/${MAIN}"
    skipped=$((skipped + 1))
    return 0
  fi
  if [ -n "$(git -C "${wt}" status --porcelain 2>/dev/null)" ]; then
    say "skip ${rel}: uncommitted changes (use: worktree.sh remove <task> --discard)"
    skipped=$((skipped + 1))
    return 0
  fi
  if ! cleanup_worktree_processes "${wt}"; then
    say "skip ${rel}: failed to stop simulator/Metro processes"
    skipped=$((skipped + 1))
    return 0
  fi
  if ! cleanup_worktree_derived_data "${wt}"; then
    say "skip ${rel}: failed to prune DerivedData"
    skipped=$((skipped + 1))
    return 0
  fi
  say "remove ${rel} + ${branch} (merged into ${UPSTREAM}/${MAIN})"
  if ! git -C "${ROOT}" worktree remove --force "${wt}" 2>/dev/null; then
    say "skip ${rel}: git worktree remove failed"
    skipped=$((skipped + 1))
    return 0
  fi
  if ! git -C "${ROOT}" branch -d "${branch}" 2>/dev/null; then
    echo "    note: branch ${branch} kept (delete with: git branch -D ${branch})" >&2
  fi
  removed=$((removed + 1))
}

cmd_clean() {
  local removed=0 skipped=0 orphans=0
  local merged="" b d line wt="" branch="" registered=""

  say "fetch ${UPSTREAM} (sweep against latest ${UPSTREAM}/${MAIN})"
  if ! git -C "${ROOT}" fetch "${UPSTREAM}" --prune 2>/dev/null; then
    say "warning: git fetch ${UPSTREAM} failed; using local ${UPSTREAM}/${MAIN} (conservative)"
  fi
  if ! git -C "${ROOT}" rev-parse --verify --quiet "${UPSTREAM}/${MAIN}" >/dev/null 2>&1; then
    die "${UPSTREAM}/${MAIN} unknown; run: git fetch ${UPSTREAM}"
  fi
  merged="$(git -C "${ROOT}" for-each-ref --merged="${UPSTREAM}/${MAIN}" --format='%(refname:short)' refs/heads)"

  while IFS= read -r line; do
    case "${line}" in
      worktree*)
        if [ -n "${wt}" ]; then clean_one "${wt}" "${branch}"; fi
        wt="${line#worktree }"
        branch=""
        ;;
      branch*)
        branch="${line#branch refs/heads/}"
        ;;
      detached)
        branch=""
        ;;
    esac
  done < <(git -C "${ROOT}" worktree list --porcelain)
  if [ -n "${wt}" ]; then clean_one "${wt}" "${branch}"; fi

  while IFS= read -r b; do
    [ -z "${b}" ] && continue
    is_managed_branch "${b}" || continue
    if git -C "${ROOT}" show-ref --verify --quiet "refs/heads/${b}" && git -C "${ROOT}" branch -d "${b}" >/dev/null 2>&1; then
      say "delete ${b} (merged into ${UPSTREAM}/${MAIN}, no worktree)"
      removed=$((removed + 1))
    fi
  done <<EOF
${merged}
EOF

  if [ -d "${WT_DIR}" ]; then
    while IFS= read -r line; do
      case "${line}" in
        worktree*) registered="${registered}${line#worktree }
" ;;
      esac
    done < <(git -C "${ROOT}" worktree list --porcelain)
    for d in "${WT_DIR}"/*; do
      [ -e "${d}" ] || continue
      if ! printf '%s\n' "${registered}" | grep -Fqx "${d}"; then
        echo "  - orphan: ${d#${ROOT}/}"
        orphans=$((orphans + 1))
      fi
    done
  fi

  git -C "${ROOT}" worktree prune
  say "clean done: removed ${removed}, skipped ${skipped}, orphan dirs ${orphans}"
}

cmd_rescue_primary() {
  local task="" no_sync=0
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --task)
        shift || true
        [ "$#" -gt 0 ] && [ -n "${1:-}" ] || die "--task requires a value"
        task="$1"
        ;;
      --task=*)
        task="${1#--task=}"
        [ -n "${task}" ] || die "--task requires a value"
        ;;
      --no-sync)
        no_sync=1
        ;;
      *)
        die "unknown flag for rescue-primary: $1 (allowed: --task <name>, --no-sync)"
        ;;
    esac
    shift || true
  done

  local primary_branch
  primary_branch="$(git -C "${ROOT}" symbolic-ref --short HEAD 2>/dev/null || true)"
  [ "${primary_branch}" = "${MAIN}" ] || die "primary checkout must be on ${MAIN} for rescue-primary (got: ${primary_branch:-detached})"

  local primary_head
  primary_head="$(git -C "${ROOT}" rev-parse HEAD)"

  if primary_is_clean; then
    say "primary checkout is already clean"
    if [ "${no_sync}" -eq 0 ]; then
      git -C "${ROOT}" pull --ff-only "${UPSTREAM}" "${MAIN}" || die "git pull --ff-only ${UPSTREAM} ${MAIN} failed"
    fi
    local synced_head
    synced_head="$(git -C "${ROOT}" rev-parse HEAD)"
    echo "RESCUE_WORKTREE="
    echo "RESCUE_BRANCH="
    echo "RESCUE_BASE=${primary_head}"
    echo "PRIMARY_HEAD=${synced_head}"
    return 0
  fi

  [ -n "${task}" ] || task="rescue-primary-$(date +%Y%m%d-%H%M%S)"
  validate_task "${task}"
  local branch="chore/${task}"
  local wt="${WT_DIR}/${task}"
  [ -e "${wt}" ] && die "rescue worktree already exists: ${wt#${ROOT}/}"
  if git -C "${ROOT}" show-ref --verify --quiet "refs/heads/${branch}"; then
    die "rescue branch already exists: ${branch}"
  fi

  mkdir -p "${WT_DIR}"
  local path
  local -a tracked_paths=()
  while IFS= read -r -d '' path; do
    [ -n "${path}" ] && tracked_paths+=("${path}")
  done < <(git -C "${ROOT}" diff --no-renames --name-only -z HEAD)

  local -a staged_paths=()
  while IFS= read -r -d '' path; do
    [ -n "${path}" ] && staged_paths+=("${path}")
  done < <(git -C "${ROOT}" diff --no-renames --cached --name-only -z)

  local -a untracked_paths=()
  while IFS= read -r -d '' path; do
    [ -n "${path}" ] && untracked_paths+=("${path}")
  done < <(git -C "${ROOT}" ls-files --others --exclude-standard -z -- . ':!.worktrees' ':!.worktrees/*')

  say "creating rescue worktree ${wt#${ROOT}/} on ${branch} at ${primary_head}..."
  git -C "${ROOT}" worktree add -b "${branch}" "${wt}" "${primary_head}" || die "failed to create rescue worktree"

  if [ "${#tracked_paths[@]}" -gt 0 ]; then
    for path in "${tracked_paths[@]}"; do
      if [ -e "${ROOT}/${path}" ] || [ -L "${ROOT}/${path}" ]; then
        mkdir -p "$(dirname "${wt}/${path}")"
        rm -f "${wt}/${path}"
        cp -pPR "${ROOT}/${path}" "${wt}/${path}"
      else
        rm -f "${wt}/${path}"
      fi
    done
  fi
  if [ "${#staged_paths[@]}" -gt 0 ]; then
    for path in "${staged_paths[@]}"; do
      if [ -e "${wt}/${path}" ] || [ -L "${wt}/${path}" ]; then
        git -C "${wt}" add -- "${path}"
      elif git -C "${wt}" ls-files --error-unmatch -- "${path}" >/dev/null 2>&1; then
        git -C "${wt}" rm -qf -- "${path}"
      fi
    done
  fi
  if [ "${#untracked_paths[@]}" -gt 0 ]; then
    for path in "${untracked_paths[@]}"; do
      if [ -d "${ROOT}/${path}" ] && [ ! -L "${ROOT}/${path}" ]; then
        mkdir -p "${wt}/${path}"
        cp -pPR "${ROOT}/${path}/." "${wt}/${path}/"
      else
        mkdir -p "$(dirname "${wt}/${path}")"
        cp -pPR "${ROOT}/${path}" "${wt}/${path}"
      fi
    done
  fi

  local src_diff dst_diff src_diff_hash dst_diff_hash
  src_diff="$(git -C "${ROOT}" diff --binary --full-index HEAD)"
  dst_diff="$(git -C "${wt}" diff --binary --full-index HEAD)"
  src_diff_hash="$(hash_string "${src_diff}")"
  dst_diff_hash="$(hash_string "${dst_diff}")"
  if [ "${src_diff_hash}" != "${dst_diff_hash}" ]; then
    die "double-verification failed: tracked diff hash mismatch (primary kept untouched; inspect ${wt#${ROOT}/})"
  fi

  local src_untracked dst_untracked
  src_untracked="$(primary_untracked_lines)"
  dst_untracked="$(git -C "${wt}" ls-files --others --exclude-standard -- . ':!.worktrees' ':!.worktrees/*')"
  if [ "${src_untracked}" != "${dst_untracked}" ]; then
    die "double-verification failed: untracked file list mismatch (primary kept untouched; inspect ${wt#${ROOT}/})"
  fi
  if [ "${#untracked_paths[@]}" -gt 0 ]; then
    for path in "${untracked_paths[@]}"; do
      if [ -f "${ROOT}/${path}" ] && [ ! -L "${ROOT}/${path}" ]; then
        if [ "$(hash_file "${ROOT}/${path}")" != "$(hash_file "${wt}/${path}")" ]; then
          die "double-verification failed: SHA-256 mismatch for ${path} (primary kept untouched)"
        fi
      fi
    done
  fi

  say "double-verification passed; cleaning primary checkout..."
  git -C "${ROOT}" reset --hard HEAD >/dev/null
  if [ "${#untracked_paths[@]}" -gt 0 ]; then
    for path in "${untracked_paths[@]}"; do
      rm -rf "${ROOT:?}/${path}"
      local pdir
      pdir="$(dirname "${ROOT}/${path}")"
      while [ "${pdir}" != "${ROOT}" ]; do
        rmdir "${pdir}" 2>/dev/null || break
        pdir="$(dirname "${pdir}")"
      done
    done
  fi
  if ! primary_is_clean; then
    die "primary checkout still dirty after rescue; aborting sync"
  fi

  local new_primary_head="${primary_head}"
  if [ "${no_sync}" -eq 0 ]; then
    git -C "${ROOT}" pull --ff-only "${UPSTREAM}" "${MAIN}" || die "git pull --ff-only ${UPSTREAM} ${MAIN} failed"
    new_primary_head="$(git -C "${ROOT}" rev-parse HEAD)"
  fi

  echo "RESCUE_WORKTREE=${wt#${ROOT}/}"
  echo "RESCUE_BRANCH=${branch}"
  echo "RESCUE_BASE=${primary_head}"
  echo "PRIMARY_HEAD=${new_primary_head}"
}

usage() {
  cat <<'EOF'
worktree.sh — Full-lifecycle worktree automation for omnimux-influencer-app.

Usage:
  worktree.sh new <task> [base] [--type feat|fix|chore|docs|refactor] [--install]
  worktree.sh list
  worktree.sh audit
  worktree.sh sync
  worktree.sh merge <task> [--pr <num>] [--method squash|merge|rebase] [--skip-checks] [--keep-worktree]
  worktree.sh ship <task> --pr <num> [--keep-worktree]
  worktree.sh rescue-primary [--task <name>] [--no-sync]
  worktree.sh remove <task> [--discard] [--abandon] [--pr <num>]
  worktree.sh prune
  worktree.sh clean
  worktree.sh stale
  worktree.sh help
EOF
}

cmd="${1:-}"
shift || true
case "${cmd}" in
  new)            [ "$#" -ge 1 ] || die "usage: worktree.sh new <task> [base] [--type feat|fix|chore|docs|refactor] [--install]"; cmd_new "$@" ;;
  list)           cmd_list ;;
  audit)          cmd_audit ;;
  sync)           cmd_sync ;;
  merge)          [ "$#" -ge 1 ] || die "usage: worktree.sh merge <task> [--pr <num>] [--method squash|merge|rebase] [--skip-checks] [--keep-worktree]"; cmd_merge "$@" ;;
  ship)           [ "$#" -ge 1 ] || die "usage: worktree.sh ship <task> --pr <num> [--keep-worktree]"; cmd_ship "$@" ;;
  rescue-primary) cmd_rescue_primary "$@" ;;
  remove)         [ "$#" -ge 1 ] || die "usage: worktree.sh remove <task> [--discard] [--abandon] [--pr <num>]"; cmd_remove "$@" ;;
  prune)          cmd_prune ;;
  clean)          cmd_clean ;;
  stale)          cmd_stale ;;
  help | -h | --help) usage ;;
  "")             usage; exit 1 ;;
  *)              die "unknown command: ${cmd} (see: worktree.sh help)" ;;
esac

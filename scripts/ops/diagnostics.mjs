/**
 * Shared self-healing diagnostic formatter for ops gates and hooks.
 * Emits structured location, observed value, allowed constraint, and an
 * actionable fix command so agents can recover deterministically.
 */

export function formatDiagnostic({ scope, rule, target, observed, constraint, fix }) {
  return [
    `[${scope}] FAIL ${rule}: ${target}`,
    `  observed:   ${observed}`,
    `  constraint: ${constraint}`,
    `  fix:        ${fix}`,
  ].join('\n');
}

export function formatDiagnostics(scope, problems) {
  return problems
    .map((problem) =>
      formatDiagnostic({
        scope,
        rule: problem.rule,
        target: problem.target ?? problem.path,
        observed: problem.observed,
        constraint: problem.constraint,
        fix: problem.fix,
      }),
    )
    .join('\n\n');
}

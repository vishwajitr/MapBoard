#!/usr/bin/env bash
# MapBoard security scan: dependency audit + risky-pattern grep.
# Exit code 1 when production dependencies have high/critical advisories,
# a secrets file is tracked, or an admin route lacks isAdmin().
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
hr() { printf '\n== %s ==\n' "$1"; }

hr "npm audit (production dependencies)"
if ! npm audit --omit=dev --audit-level=high; then
  echo "!! high/critical advisories in production dependencies"; fail=1
fi

hr "npm audit (all, informational)"
npm audit --audit-level=critical >/dev/null 2>&1 && echo "no critical advisories in dev dependencies" || npm audit 2>/dev/null | tail -5

CODE="app components lib scripts"

hr "SQL built with template strings (check each inserts constants only)"
grep -rnE --include=*.ts --include=*.tsx 'query\(\s*`[^`]*\$\{' $CODE || echo "none on one line"
grep -rnE --include=*.ts '\$\{[A-Z_]+\(' lib/ownerStats.ts 2>/dev/null || true

hr "Raw HTML injection points (must be constant icons or qrcode output)"
grep -rnE --include=*.ts --include=*.tsx 'dangerouslySetInnerHTML|\.innerHTML\s*=|outerHTML|insertAdjacentHTML|document\.write' $CODE || echo "none"

hr "eval / dynamic code"
grep -rnE --include=*.ts --include=*.tsx '\beval\(|new Function\(' $CODE || echo "none"

hr "Admin routes without isAdmin()"
missing=0
for f in $(find app/api/admin -name 'route.ts'); do
  handlers=$(grep -cE 'export async function (GET|POST|PUT|PATCH|DELETE)' "$f")
  checks=$(grep -c 'isAdmin(req)' "$f")
  if [ "$checks" -lt "$handlers" ]; then echo "!! $f: $handlers handlers, $checks isAdmin checks"; missing=1; fi
done
[ $missing -eq 0 ] && echo "all admin handlers check isAdmin" || fail=1

hr "POST handlers without zod validation"
for f in $(grep -rlE 'export async function POST' app/api); do
  grep -qE 'safeParse|\.parse\(|verifyWebhook' "$f" || echo "?? $f has a POST without safeParse"
done

hr "Tracked secret files"
tracked=$(git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' || true)
if [ -n "$tracked" ]; then echo "!! tracked: $tracked"; fail=1; else echo "none"; fi

hr "Hard-coded secrets"
grep -rnEi --include=*.ts --include=*.tsx --include=*.js '(api[_-]?key|secret|token|password)\s*[:=]\s*["'"'"'][A-Za-z0-9_\-]{16,}' $CODE || echo "none"

hr "Result"
[ $fail -eq 0 ] && echo "No blocking issues found by the automated scan. Now do the manual checklist in .claude/skills/security-check/SKILL.md." || echo "Blocking issues found (see !! lines)."
exit $fail

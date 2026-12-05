#!/bin/bash
# P040-FIX-R1 full acceptance re-run on the pre-freeze tree.
# Serial; appends to gates-fix-r1.log with exit codes. Run from 04_source/.
# Gate definitions are anchored to the frozen plan §8 (acceptance matrix)
# and §12 (delivery checklist); see RESULT.md §5 for the mapping.
LOG="/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-FIX-R1/gates-fix-r1.log"
cd /home/hatch/workspace/projects/P040-providercontract/04_source || exit 1
run() {
  echo "=== $* ===" >> "$LOG"
  "$@" >> "$LOG" 2>&1
  echo "EXIT=$? :: $*" >> "$LOG"
}
{
  echo "P040-FIX-R1 gates run — $(date -u +%Y-%m-%dT%H:%M:%SZ) — pre-freeze tree (HEAD e23e113 + FIX-R1 fixes)"
  echo "node $(node -v) npm $(npm -v) python3 $(python3 --version 2>&1)"
} >> "$LOG"
case "$1" in
  fast)
    run npm run lint
    run npm run typecheck
    run npm test
    run npm run test:contract
    run npm run test:fixtures
    run npm run test:normalizer
    ;;
  cli-e2e)
    run npm run test:cli
    run npm run test:e2e
    ;;
  py)
    run env LITELLM_LOCAL_MODEL_COST_MAP=true python3 -m pytest adapters/litellm-python/tests -q
    ;;
  live)
    run npm run contract:mutations
    run npm run contract:run -- --suite core
    run npm run verify:determinism -- --runs 100
    ;;
  offline)
    run npm run verify:offline
    run npm run doctor
    run npm run verify:s0
    run npm run verify:release
    ;;
  privacy)
    run node ../03_tasks/handoffs/P040-T014/privacy-scan.mjs
    ;;
esac
echo "chunk $1 done"

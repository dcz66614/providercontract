#!/bin/bash
# P040-T014 full acceptance re-run on the frozen tree (freeze cc1fc95).
# Serial; appends to gates-t014.log with exit codes. Run from 04_source/.
LOG="/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T014/gates-t014.log"
cd /home/hatch/workspace/projects/P040-providercontract/04_source || exit 1
run() {
  echo "=== $* ===" >> "$LOG"
  "$@" >> "$LOG" 2>&1
  echo "EXIT=$? :: $*" >> "$LOG"
}
{
  echo "P040-T014 gates run — $(date -u +%Y-%m-%dT%H:%M:%SZ) — freeze cc1fc95"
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
esac
echo "chunk $1 done"

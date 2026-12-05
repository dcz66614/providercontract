#!/bin/bash
# P040 FIX-R1 clean-room re-verification from the F2 ZIP (65c06c1).
# Follows HOW_TO_REPRODUCE.md §2. Log: cleanroom.log in this handoff.
set -u
ROOT=/home/hatch/workspace/projects/P040-providercontract
CR=$ROOT/03_tasks/handoffs/P040-FIX-R1/cleanroom-tmp/p040-providercontract
LOG=$ROOT/03_tasks/handoffs/P040-FIX-R1/cleanroom.log
{
echo "=== FIX-R1 clean-room: F2 ZIP 65c06c1, 4,574,456 B, fcfea69a... ==="
echo "node $(node --version), npm $(npm --version), python3 $(python3 --version)"
date -u +"started %Y-%m-%dT%H:%M:%SZ"
rm -rf $ROOT/03_tasks/handoffs/P040-FIX-R1/cleanroom-tmp
mkdir -p $ROOT/03_tasks/handoffs/P040-FIX-R1/cleanroom-tmp
unzip -q $ROOT/08_release/source-release.zip -d $ROOT/03_tasks/handoffs/P040-FIX-R1/cleanroom-tmp
echo "EXIT=$? :: unzip"
cp -r $ROOT/08_release $CR/08_release
echo "EXIT=$? :: cp 08_release"
cd $CR
git init -q && git add -A
echo "EXIT=$? :: git init + add"
cd $CR/04_source/adapters/litellm-python
python3 -m venv .venv && . .venv/bin/activate && python -m pip install -r requirements.lock
echo "EXIT=$? :: venv + pip install -r requirements.lock"
cd $CR/04_source
npm ci --offline
echo "EXIT=$? :: npm ci --offline"
if [ $? -ne 0 ]; then echo "offline failed, trying online npm ci"; npm ci; echo "EXIT=$? :: npm ci (online fallback)"; fi
npm run build
echo "EXIT=$? :: npm run build"
npm run verify:release
echo "EXIT=$? :: npm run verify:release"
npm test 2>&1 | tail -3
echo "EXIT=$? :: npm test"
date -u +"finished %Y-%m-%dT%H:%M:%SZ"
} 2>&1 | tee $LOG

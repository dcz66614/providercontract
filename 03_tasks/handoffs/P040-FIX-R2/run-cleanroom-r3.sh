#!/bin/bash
# P040 FIX-R2 clean-room re-verification from the F3 ZIP (F3-HASH, ZIP-BYTES B, ZIP-SHA...).
# Follows HOW_TO_REPRODUCE.md §2, plus the FIX-R2 doctor proof: `npm run doctor`
# with LITELLM_LOCAL_MODEL_COST_MAP explicitly UNSET — this is the clean-room
# proof of the P0-R2-01 fix (R2's clean-room failed exactly this check, 203/204,
# because the import fetched the remote cost map for 17.4 s).
# Log: cleanroom.log in this handoff.
set -u
ROOT=/home/hatch/workspace/projects/P040-providercontract
CR=$ROOT/03_tasks/handoffs/P040-FIX-R2/cleanroom-tmp/p040-providercontract
LOG=$ROOT/03_tasks/handoffs/P040-FIX-R2/cleanroom.log
{
echo "=== FIX-R2 clean-room: F3 ZIP F3-HASH, ZIP-BYTES B, ZIP-SHA... ==="
echo "node $(node --version), npm $(npm --version), python3 $(python3 --version)"
date -u +"started %Y-%m-%dT%H:%M:%SZ"
rm -rf $ROOT/03_tasks/handoffs/P040-FIX-R2/cleanroom-tmp
mkdir -p $ROOT/03_tasks/handoffs/P040-FIX-R2/cleanroom-tmp
unzip -q $ROOT/08_release/source-release.zip -d $ROOT/03_tasks/handoffs/P040-FIX-R2/cleanroom-tmp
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
npm test
echo "EXIT=$? :: npm test"
# P0-R2-01 proof: doctor with the env var explicitly UNSET (no pipe, so EXIT is real).
# Must print "doctor PASS — 8/8 checks" and exit 0. The OS-level zero-external-
# connect proof is the verify:offline doctor strace phase on the pre-freeze tree
# (gates-fix-r2.log, 0 connects, 0 hostname hits, twice); this clean-room run
# proves the shipped ZIP's doctor no longer needs the variable at all.
env -u LITELLM_LOCAL_MODEL_COST_MAP npm run doctor
echo "EXIT=$? :: npm run doctor (LITELLM_LOCAL_MODEL_COST_MAP unset)"
date -u +"finished %Y-%m-%dT%H:%M:%SZ"
} 2>&1 | tee $LOG

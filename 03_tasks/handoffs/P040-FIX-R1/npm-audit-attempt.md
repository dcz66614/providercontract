# npm audit attempt (FIX-R1-06 evidence, 2026-12-04 ~18:51 GMT)

Command (from 04_source/): `npm audit --json`
Result: exit 1 — `403 Forbidden - POST https://registry.npmjs.org/-/npm/v1/security/audits/quick - policy_denied`
(`x-hatch-policy: zz_managed_internal_spaces_package_registries`;
`POST /-/npm/v1/security/audits/quick not permitted by policy`).
Raw response saved as npm-audit-attempt.json in this handoff.

Interpretation: the VM egress policy blocks the npm audit endpoint
specifically. Plain GET registry lookups DO work on this VM (T014's
build-release.py resolved all 152 npm + 60 Python licenses via the
registry/PyPI), so the block is endpoint-specific, not general egress.
Conclusion: no vulnerability scan was performed for this release.
The SBOM license scan covers licenses only and is NOT a substitute for a
vulnerability scan. The R2 draft states this honestly; it does not claim
otherwise.

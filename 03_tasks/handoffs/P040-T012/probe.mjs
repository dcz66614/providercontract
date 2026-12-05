import { judgeFixture } from "/home/hatch/workspace/projects/P040-providercontract/04_source/dist/oracle/oracle.js";
import { loadCleanFixtures, loadGoldenFile } from "/home/hatch/workspace/projects/P040-providercontract/04_source/dist/core/fixture-schema.js";
const { fixtures } = loadCleanFixtures("/home/hatch/workspace/projects/P040-providercontract/05_tests/fixtures/clean");
const { golden } = loadGoldenFile("/home/hatch/workspace/projects/P040-providercontract/05_tests/golden/openai-node.json");
// Base: real frozen capture for the refusal fixture (wire carries refusal).
import { readFileSync } from "node:fs";
const caps = JSON.parse(readFileSync("/home/hatch/workspace/projects/P040-providercontract/07_evidence/t004/openai-adapter-captures.json", "utf8"));
const refusalWire = caps.verdicts.find(v => v.fixture_id === "OPENAI-BOUNDARY-REFUSAL-01").wire;
const refusalFx = fixtures.find(f => f.fixture_id === "OPENAI-BOUNDARY-REFUSAL-01");
const contract = golden.contracts["OPENAI-BOUNDARY-REFUSAL-01"];
// Probe A: wire is a SUCCESS text response, but adapter records normalizedError REFUSAL.
// (i.e. adapter error contradicts the wire; fixture expects REFUSAL.)
const successWire = JSON.parse(JSON.stringify(caps.verdicts.find(v => v.fixture_id === "OPENAI-JSONSCHEMA-BASIC-01").wire));
successWire.fixtureId = "OPENAI-BOUNDARY-REFUSAL-01";
successWire.normalizedResult = undefined;
successWire.normalizedError = { category: "REFUSAL", messageClass: "NoObjectGeneratedError" };
const vA = judgeFixture({ fixture: refusalFx, golden: contract, observation: successWire });
console.log("Probe A (success wire + adapter REFUSAL error, refusal fixture):", vA.verdict, JSON.stringify(vA.findings));
// Probe B: same mutant observation judged against the BASIC fixture (expects STRUCTURED_TEXT).
const basicFx = fixtures.find(f => f.fixture_id === "OPENAI-JSONSCHEMA-BASIC-01");
const basicContract = golden.contracts["OPENAI-JSONSCHEMA-BASIC-01"];
const vB = judgeFixture({ fixture: basicFx, golden: basicContract, observation: successWire });
console.log("Probe B (same observation, basic fixture):", vB.verdict, JSON.stringify(vB.findings.map(f=>f.code)));
// Probe C: canonicalize undefined vs null
import { canonicalize, deepEqual } from "/home/hatch/workspace/projects/P040-providercontract/04_source/dist/oracle/canonicalize.js";
console.log("deepEqual(undefined, null) =", deepEqual(undefined, null));

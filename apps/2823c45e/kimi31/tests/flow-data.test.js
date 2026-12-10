import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateFlowData, fetchFlowData, FlowDataError } from "../flow-data.js";

const expectedIds = ["one", "two"];

function validPayload() {
  return {
    version: 1,
    tubes: [
      { id: "one", label: "One", rate: 1.2, initialOffset: 0.1 },
      { id: "two", label: "Two", rate: 0, initialOffset: -0.2 },
    ],
  };
}

test("bundled flow data is valid", async () => {
  const payload = JSON.parse(await readFile(new URL("../public/data/flow-rates.json", import.meta.url), "utf8"));
  const result = validateFlowData(payload, payload.tubes.map((tube) => tube.id));
  assert.equal(result.tubes.length, 7);
  assert.equal(result.tubes[0].rate, 1.32);
});

test("valid data is normalized and frozen", () => {
  const result = validateFlowData(validPayload(), expectedIds);
  assert.equal(result.tubes[1].rate, 0);
  assert.equal(Object.isFrozen(result.tubes), true);
  assert.equal(Object.isFrozen(result.tubes[0]), true);
});

test("invalid entries are rejected", () => {
  const invalidPayloads = [
    null,
    [],
    {},
    { version: 2, tubes: [] },
    { version: 1, tubes: {} },
    { version: 1, tubes: [{ id: "one", rate: 1, initialOffset: 0 }] },
    { version: 1, tubes: [{ id: "one", rate: 1, initialOffset: 0 }, { id: "one", rate: 1, initialOffset: 0 }] },
    { version: 1, tubes: [{ id: "one", rate: -1, initialOffset: 0 }, { id: "two", rate: 1, initialOffset: 0 }] },
    { version: 1, tubes: [{ id: "one", rate: "fast", initialOffset: 0 }, { id: "two", rate: 1, initialOffset: 0 }] },
    { version: 1, tubes: [{ id: "one", rate: 1, initialOffset: null }, { id: "two", rate: 1, initialOffset: 0 }] },
  ];
  for (const payload of invalidPayloads) {
    assert.throws(() => validateFlowData(payload, expectedIds), FlowDataError);
  }
});

test("malformed fetched JSON is rejected", async () => {
  const fetchImplementation = async () => ({
    ok: true,
    json: async () => { throw new SyntaxError("bad json"); },
  });
  await assert.rejects(fetchFlowData("flow-rates.json", expectedIds, fetchImplementation), /malformed JSON/);
});

test("HTTP failures are rejected", async () => {
  const fetchImplementation = async () => ({ ok: false, status: 503 });
  await assert.rejects(fetchFlowData("flow-rates.json", expectedIds, fetchImplementation), /HTTP 503/);
});

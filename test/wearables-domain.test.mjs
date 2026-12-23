import test from "node:test";
import assert from "node:assert/strict";
import { dedupeWearableRecords, normalizeWearableRecord, wearableRecordKey } from "../packages/domain/src/wearables.js";

const valid = {
  source: "samsung_health_data_sdk",
  recordId: "energy-2026-12-23",
  metric: "energy_score",
  value: 82,
  unit: "score",
  startAt: "2026-12-23T00:00:00-03:00",
  endAt: "2026-12-23T23:59:59-03:00",
  observedAt: "2026-12-23T07:00:00-03:00",
  syncedAt: "2026-12-23T07:05:00-03:00",
  sourceDeviceId: "watch-1",
  sourceDeviceType: "WATCH",
  timeZoneOffsetMinutes: -180,
};

test("normalizes a Samsung Energy Score while preserving source and timestamps", () => {
  const result = normalizeWearableRecord(valid);
  assert.equal(result.metric, "energy_score");
  assert.equal(result.value, 82);
  assert.equal(result.source, "samsung_health_data_sdk");
  assert.equal(result.startAt, "2026-12-23T03:00:00.000Z");
  assert.equal(result.timeZoneOffsetMinutes, -180);
});

test("rejects unsupported sources, units, metrics, invalid ranges and missing timestamps", () => {
  assert.equal(normalizeWearableRecord({ ...valid, source: "unknown" }), null);
  assert.equal(normalizeWearableRecord({ ...valid, metric: "steps", unit: "kcal" }), null);
  assert.equal(normalizeWearableRecord({ ...valid, metric: "heart_rate", unit: "bpm", value: 300 }), null);
  assert.equal(normalizeWearableRecord({ ...valid, endAt: "2026-12-22T00:00:00Z" }), null);
  assert.equal(normalizeWearableRecord({ ...valid, observedAt: "not-a-date" }), null);
  assert.equal(normalizeWearableRecord({ ...valid, metric: "sleep_stage_duration", unit: "s", stage: "awake" }).stage, "awake");
  assert.equal(normalizeWearableRecord({ ...valid, metric: "sleep_stage_duration", unit: "s", stage: "unknown" }), null);
});

test("deduplicates only identical source record IDs and keeps the latest sync", () => {
  const older = { ...valid, syncedAt: "2026-12-23T07:01:00Z", value: 80 };
  const newer = { ...valid, syncedAt: "2026-12-23T07:05:00Z", value: 82 };
  const otherSource = { ...valid, source: "health_connect", recordId: "energy-2026-12-23" };
  const result = dedupeWearableRecords([older, newer, otherSource, { ...valid, value: -1 }]);
  assert.equal(result.length, 2);
  assert.equal(result.find(item => item.source === "samsung_health_data_sdk").value, 82);
  assert.equal(wearableRecordKey(valid), "samsung_health_data_sdk:energy-2026-12-23");
});

test("does not merge different sources into one record identity", () => {
  const healthConnect = { ...valid, source: "health_connect", recordId: "same-id" };
  const samsung = { ...valid, recordId: "same-id" };
  assert.equal(dedupeWearableRecords([healthConnect, samsung]).length, 2);
});

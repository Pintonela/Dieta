const SOURCE_SET = new Set(["health_connect", "samsung_health_data_sdk"]);
const METRIC_UNITS = Object.freeze({
  steps: "count",
  distance: "m",
  active_calories: "kcal",
  total_calories: "kcal",
  activity_time: "s",
  sleep_duration: "s",
  sleep_stage_duration: "s",
  heart_rate: "bpm",
  hrv: "ms",
  energy_score: "score",
  body_weight: "kg",
  body_fat: "%",
  blood_oxygen: "%",
  floors_climbed: "count",
});
const SLEEP_STAGES = new Set(["awake", "light", "deep", "rem"]);
const MAX_RECORD_ID = 256;
const MAX_DEVICE_ID = 256;

function boundedText(value, maxLength) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= maxLength ? text : null;
}

function isoTimestamp(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const timestamp = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function normalizeWearableRecord(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const source = boundedText(input.source, 40);
  const recordId = boundedText(input.recordId, MAX_RECORD_ID);
  const metric = boundedText(input.metric, 40);
  const unit = boundedText(input.unit, 16);
  const startAt = isoTimestamp(input.startAt);
  const endAt = isoTimestamp(input.endAt);
  const observedAt = isoTimestamp(input.observedAt);
  const syncedAt = input.syncedAt == null ? null : isoTimestamp(input.syncedAt);
  const value = input.value;
  if (!SOURCE_SET.has(source) || !recordId || !metric || !Object.hasOwn(METRIC_UNITS, metric)) return null;
  if (unit !== METRIC_UNITS[metric] || !Number.isFinite(value) || value < 0) return null;
  if (!startAt || !endAt || !observedAt || (syncedAt === null && input.syncedAt != null)) return null;
  if (Date.parse(endAt) < Date.parse(startAt)) return null;
  if (metric === "steps" || metric === "floors_climbed") {
    if (!Number.isSafeInteger(value)) return null;
  }
  if (metric === "heart_rate" && (value < 20 || value > 250)) return null;
  if ((metric === "body_fat" || metric === "blood_oxygen") && value > 100) return null;
  const stage = metric === "sleep_stage_duration" ? boundedText(input.stage, 12) : null;
  if (metric === "sleep_stage_duration" && !SLEEP_STAGES.has(stage)) return null;
  if (metric !== "sleep_stage_duration" && input.stage != null) return null;
  const sourceDeviceId = input.sourceDeviceId == null ? null : boundedText(input.sourceDeviceId, MAX_DEVICE_ID);
  if (input.sourceDeviceId != null && !sourceDeviceId) return null;
  const sourceDeviceType = input.sourceDeviceType == null ? null : boundedText(input.sourceDeviceType, 40);
  if (input.sourceDeviceType != null && !sourceDeviceType) return null;
  const timeZoneOffsetMinutes = input.timeZoneOffsetMinutes == null ? null : input.timeZoneOffsetMinutes;
  if (timeZoneOffsetMinutes !== null &&
      (!Number.isInteger(timeZoneOffsetMinutes) || timeZoneOffsetMinutes < -840 || timeZoneOffsetMinutes > 840)) return null;
  return {
    source,
    recordId,
    metric,
    value,
    unit,
    startAt,
    endAt,
    observedAt,
    syncedAt,
    sourceDeviceId,
    sourceDeviceType,
    timeZoneOffsetMinutes,
    stage,
  };
}

export function dedupeWearableRecords(records) {
  const byKey = new Map();
  for (const candidate of Array.isArray(records) ? records : []) {
    const record = normalizeWearableRecord(candidate);
    if (!record) continue;
    const key = record.source + ":" + record.recordId;
    const current = byKey.get(key);
    const candidateTime = Date.parse(record.syncedAt || record.observedAt);
    const currentTime = current ? Date.parse(current.syncedAt || current.observedAt) : -Infinity;
    if (!current || candidateTime >= currentTime) byKey.set(key, record);
  }
  return [...byKey.values()].sort((a, b) =>
    a.startAt.localeCompare(b.startAt) || a.source.localeCompare(b.source) || a.recordId.localeCompare(b.recordId)
  );
}

export function wearableRecordKey(record) {
  const normalized = normalizeWearableRecord(record);
  return normalized ? normalized.source + ":" + normalized.recordId : null;
}

export const WEARABLE_METRIC_UNITS = METRIC_UNITS;

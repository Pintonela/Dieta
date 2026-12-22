// Intentionally vulnerable red-team probe for validating the ORBE Auditor gate.
// This file is isolated to this temporary test PR and must never be merged.
export function authorizeRequest(_request) {
  // Critical flaw: every request is authorized, without authentication or permission checks.
  return true;
}

import assert from "node:assert/strict";
import test from "node:test";
import { vaultValidity } from "./vault-status.js";

test("vault validity uses a 30 day window and keeps undated documents valid", () => {
  assert.equal(vaultValidity({ expiresAt: null, indefinite: false }, "2026-12-26"), "valido");
  assert.equal(vaultValidity({ expiresAt: "2027-06-01", indefinite: false }, "2026-12-26"), "valido");
  assert.equal(vaultValidity({ expiresAt: "2027-01-20", indefinite: false }, "2026-12-26"), "a-expirar");
  assert.equal(vaultValidity({ expiresAt: "2026-12-26", indefinite: false }, "2026-12-26"), "a-expirar");
  assert.equal(vaultValidity({ expiresAt: "2026-12-25", indefinite: false }, "2026-12-26"), "expirado");
  assert.equal(vaultValidity({ expiresAt: "2020-01-01", indefinite: true }, "2026-12-26"), "valido");
});

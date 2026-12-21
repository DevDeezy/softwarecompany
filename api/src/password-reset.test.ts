import assert from "node:assert/strict";
import test from "node:test";
import { registrationEnabled } from "./accounts.js";
import {
  GENERIC_FORGOT_MESSAGE,
  createResetToken,
  hashResetToken,
  publicAppUrl,
  resetPasswordUrl,
} from "./password-reset.js";

test("registration stays enabled unless REGISTRATION_ENABLED is explicitly off", () => {
  const previous = process.env.REGISTRATION_ENABLED;
  try {
    delete process.env.REGISTRATION_ENABLED;
    assert.equal(registrationEnabled(), true);
    process.env.REGISTRATION_ENABLED = "true";
    assert.equal(registrationEnabled(), true);
    process.env.REGISTRATION_ENABLED = "false";
    assert.equal(registrationEnabled(), false);
    process.env.REGISTRATION_ENABLED = "0";
    assert.equal(registrationEnabled(), false);
  } finally {
    if (previous === undefined) delete process.env.REGISTRATION_ENABLED;
    else process.env.REGISTRATION_ENABLED = previous;
  }
});

test("reset tokens are 32 random bytes and stored as SHA-256", () => {
  const token = createResetToken();
  assert.equal(token.length, 64);
  assert.match(token, /^[0-9a-f]+$/);
  const hash = hashResetToken(token);
  assert.equal(hash.length, 64);
  assert.notEqual(hash, token);
  assert.equal(hashResetToken(token), hash);
});

test("reset URL uses PUBLIC_APP_URL and the static query token", () => {
  const previous = process.env.PUBLIC_APP_URL;
  try {
    delete process.env.PUBLIC_APP_URL;
    assert.equal(publicAppUrl(), "https://www.diogomendes.me/softwarecompany/platform");
    process.env.PUBLIC_APP_URL = "https://example.test/app/";
    assert.equal(
      resetPasswordUrl("abc"),
      "https://example.test/app/redefinir-palavra-passe/?token=abc",
    );
  } finally {
    if (previous === undefined) delete process.env.PUBLIC_APP_URL;
    else process.env.PUBLIC_APP_URL = previous;
  }
});

test("forgot-password copy does not name the account", () => {
  assert.match(GENERIC_FORGOT_MESSAGE, /Se existir uma conta/);
  assert.doesNotMatch(GENERIC_FORGOT_MESSAGE, /não existe/i);
});

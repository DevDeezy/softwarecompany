import assert from "node:assert/strict";
import test from "node:test";
import { frontendUrl, isEmailConfigured } from "./mail.js";

test("ingestion email stays unconfigured until Resend or SMTP is set", () => {
  assert.equal(isEmailConfigured({}), false);
  assert.equal(isEmailConfigured({ SMTP_HOST: "smtp.gmail.com" }), true);
  assert.equal(isEmailConfigured({ RESEND_API_KEY: "re_123" }), true);
});

test("alert links use FRONTEND_URL when it is set", () => {
  const previous = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = "https://example.test/platform/";
  assert.equal(frontendUrl(), "https://example.test/platform");
  if (previous == null) delete process.env.FRONTEND_URL;
  else process.env.FRONTEND_URL = previous;
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeE164,
  sendWhatsAppMessage,
  whatsAppConfig,
  whatsAppNotConfiguredMessage,
  whatsAppPayload,
  whatsAppRecipient,
} from "./whatsapp.js";

test("WhatsApp is unconfigured until token and phone number id exist", () => {
  const config = whatsAppConfig({});
  assert.equal(config.configured, false);
  assert.deepEqual(config.missing, ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"]);
  assert.equal(config.version, "v21.0");
  assert.match(whatsAppNotConfiguredMessage(config.missing), /WHATSAPP_ACCESS_TOKEN/);
  assert.match(whatsAppNotConfiguredMessage(config.missing), /\.env/);
});

test("E.164 numbers drop the plus only for the Meta recipient", () => {
  assert.equal(normalizeE164(" +351 912 345 678 "), "+351912345678");
  assert.equal(whatsAppRecipient("+351912345678"), "351912345678");
});

test("a template name switches the payload and a missing config does not call Meta", async () => {
  assert.equal(whatsAppPayload("3519", "Olá", null).type, "text");
  assert.equal(whatsAppPayload("3519", "Olá", "portico_alerta").type, "template");
  let called = false;
  const result = await sendWhatsAppMessage("+351912345678", "teste", {}, async () => {
    called = true;
    return new Response("no");
  });
  assert.equal(called, false);
  assert.equal(result.ok, false);
  assert.match(result.message, /WHATSAPP_PHONE_NUMBER_ID/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { getPublicTenderReference, replaceInternalTenderId } from "./tender-reference.js";

test("public tender reference never falls back to the internal uuid", () => {
  assert.equal(
    getPublicTenderReference({
      announcementNumber: "29634/2026",
      procedureCode: "d3e679f9-83d5-4d03-8a2e-b2ebcb31e869",
      externalId: "d3e679f9-83d5-4d03-8a2e-b2ebcb31e869",
      title: "Aquisição",
    }),
    "anúncio n.º 29634/2026",
  );
  assert.equal(
    getPublicTenderReference({
      procedureCode: "d3e679f9-83d5-4d03-8a2e-b2ebcb31e869",
      externalId: "1206654132",
      title: "Aquisição",
    }),
    "1206654132",
  );
  assert.equal(
    getPublicTenderReference({
      procedureCode: "d3e679f9-83d5-4d03-8a2e-b2ebcb31e869",
      title: "Aquisição de cortinas",
    }),
    "«Aquisição de cortinas»",
  );
  assert.equal(
    replaceInternalTenderId(
      "procedimento d3e679f9-83d5-4d03-8a2e-b2ebcb31e869.",
      "d3e679f9-83d5-4d03-8a2e-b2ebcb31e869",
      "anúncio n.º 29634/2026",
    ),
    "procedimento anúncio n.º 29634/2026.",
  );
  assert.equal(
    replaceInternalTenderId(
      "procedimento 6e430c5a-8cf9-47ab-95e7-9fbf32eaeda6.",
      "53d7a0fc-054f-4b1f-ad01-0f7b15b3b82d",
      "anúncio n.º 28168/2026",
    ),
    "procedimento anúncio n.º 28168/2026.",
  );
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBeninWhatsAppUrl, normalizeBeninPhone } from "../lib/beninPhone.mjs";

test("uses international digits in WhatsApp links for local Benin numbers", () => {
  assert.equal(buildBeninWhatsAppUrl("01 97 00 00 00"), "https://wa.me/2290197000000");
});

test("does not produce WhatsApp links for missing or invalid contacts", () => {
  for (const contact of [null, "", "22997000000", "call 2290197000000"]) {
    assert.equal(buildBeninWhatsAppUrl(contact), null, String(contact));
  }
});

test("normalizes current Benin phone formats to 13 international digits", () => {
  for (const contact of [
    " +229 01 97 00 00 00 ",
    "00229 (01) 97-00-00-00",
    "2290197000000",
    "01.97.00.00.00",
    "(+229)\u00a001\u202f97 00 00 00",
  ]) {
    assert.equal(normalizeBeninPhone(contact), "2290197000000", contact);
  }
});

test("rejects empty, legacy, foreign, and malformed phone numbers", () => {
  for (const contact of [
    undefined,
    null,
    "",
    "   ",
    2290197000000,
    "97000000",
    "+229 97 00 00 00",
    "+228 01 97 00 00 00",
    "+229 02 97 00 00 00",
    "+229 01 97 00 00",
    "+229 01 97 00 00 000",
    "+01 97 00 00 00",
    "229+01 97 00 00 00",
    "+229 (01 97 00 00 00",
    "+229 01 97 00 00 00 ext. 12",
  ]) {
    assert.equal(normalizeBeninPhone(contact), null, String(contact));
  }
});

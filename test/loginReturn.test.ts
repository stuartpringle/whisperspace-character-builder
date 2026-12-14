import { test } from "node:test";
import assert from "node:assert/strict";
import { readLoginRequest, safeReturn, withoutLoginRequest } from "../src/app/loginReturn";

test("only https pages on whisperspace.com are followed", () => {
  assert.equal(safeReturn("https://rules.whisperspace.com/stress#x"), "https://rules.whisperspace.com/stress#x");
  assert.equal(safeReturn("https://whisperspace.com/"), "https://whisperspace.com/");
  for (const bad of ["http://whisperspace.com/", "https://evilwhisperspace.com/", "https://whisperspace.com.evil.io/", "https://a@evil.io", "https://x:y@whisperspace.com/", "javascript:alert(1)", "//evil.io", "/characters", "", null]) {
    assert.equal(safeReturn(bad), null, String(bad));
  }
});

test("the request: login=1, with or without a usable return", () => {
  assert.equal(readLoginRequest("?return=https://whisperspace.com/"), null);
  assert.deepEqual(readLoginRequest("?login=1"), { returnTo: null });
  assert.deepEqual(readLoginRequest("?login=1&return=https%3A%2F%2Fwhisperspace.com%2Ffaq"), { returnTo: "https://whisperspace.com/faq" });
  assert.deepEqual(readLoginRequest("?login=1&return=https%3A%2F%2Fevil.io"), { returnTo: null });
  assert.equal(withoutLoginRequest("?login=1&return=x&code=AB"), "?code=AB");
  assert.equal(withoutLoginRequest("?login=1&return=x"), "");
});

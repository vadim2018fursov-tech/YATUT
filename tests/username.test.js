import assert from "node:assert/strict";
import test from "node:test";

import {
  isValidUsername,
  normalizeUsername,
} from "../src/utils/username.js";

test("normalizeUsername trims, removes one leading @, and lowercases", () => {
  assert.equal(normalizeUsername("  @Vadym.Fursov  "), "vadym.fursov");
});

test("normalizeUsername safely handles empty values", () => {
  assert.equal(normalizeUsername(null), "");
  assert.equal(normalizeUsername(undefined), "");
  assert.equal(normalizeUsername("   "), "");
});

test("isValidUsername accepts supported usernames", () => {
  for (const value of ["abc", "user.name", "user_name", "a".repeat(30)]) {
    assert.equal(isValidUsername(value), true, value);
  }
});

test("isValidUsername rejects invalid length and unsupported characters", () => {
  for (const value of ["ab", "a".repeat(31), "user name", "ім'я", "user-name", "user@name"]) {
    assert.equal(isValidUsername(value), false, value);
  }
});

test("isValidUsername validates the normalized username", () => {
  assert.equal(isValidUsername(" @Vadym_97 "), true);
  assert.equal(isValidUsername("@@double"), false);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeEnv } from "../src/env.js";

test("blank or unexpanded extension fields count as unset", () => {
  const env = normalizeEnv({ A: "", B: "${user_config.dart_api_key}", C: "  key  ", D: "x${user_config.y}" });
  assert.equal("A" in env, false);
  assert.equal("B" in env, false);
  assert.equal(env.C, "key");
  assert.equal(env.D, "x${user_config.y}");
});

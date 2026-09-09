import assert from "node:assert/strict";
import test from "node:test";
import { formatMoney } from "./format.ts";

test("per-mile rates and small trip gross keep their cents", () => {
  assert.equal(formatMoney(0.8), "$0.80");
  assert.equal(formatMoney(0.16), "$0.16");
  assert.equal(formatMoney(3000), "$3,000");
});

import { expect, test } from "vitest";
import { extractD } from "../../scripts/lib/extract-d.js";

const wrap = (js: string) => `<html><script>const X=1;const D=${js};const pct=1;</script></html>`;

test("returns the object", () => {
  expect(extractD(wrap('{"a":{"b":[1,2]}}'))).toEqual({ a: { b: [1, 2] } });
});
test("ignores braces and quotes inside strings", () => {
  expect(extractD(wrap('{"a":"} \\" {","b":1}'))).toEqual({ a: '} " {', b: 1 });
});
test("accepts spaces around the equals sign", () => {
  expect(extractD('<script>const D = {"a":1};</script>')).toEqual({ a: 1 });
});
test("throws when the marker is missing", () => {
  expect(() => extractD("<html></html>")).toThrow("const D not found");
});
test("throws when braces never close", () => {
  expect(() => extractD('<script>const D={"a":{</script>')).toThrow("const D is not balanced");
});

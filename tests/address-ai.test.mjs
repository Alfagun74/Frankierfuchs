import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const code = readFileSync(new URL("../address-ai.js", import.meta.url), "utf8");
const ai = vm.runInNewContext(code + "\nAddressAI", {
  URL, AbortController, setTimeout, clearTimeout, TextDecoder, Response,
});
const enabled = { ...ai.defaults, aiEnabled: true, aiConsent: true, aiApiKey: "test-secret" };
const order = {
  id: "987654321", name: "Test Recipient", email: "private@example.test", phone: "+491234567890",
  raw: "Test Recipient\nExample Street\n7A\nFlat 3\nprivate@example.test\n+491234567890",
  streetLines: ["Example Street", "7A", "Flat 3"], street: "Example Street 7A", number: "", extra: "Flat 3",
  zip: "75015", city: "Paris", region: "", country: "FR", kg: "0.2",
};
const suggestion = { street: "Example Street", number: "7A", extra: "Flat 3" };
const reply = value => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }));
const deps = value => ({ allowed: async () => true, fetch: async () => reply(value) });
test("AI OFF and consent absent never access API", async () => {
  for (const s of [ai.defaults, { ...enabled, aiConsent: false }, { ...enabled, aiEnabled: false }]) {
    const result = await ai.check(s, order, { allowed: () => assert.fail("permission called"), fetch: () => assert.fail("network called") });
    assert.equal(result.status, "unavailable");
  }
});
test("OpenAI-compatible endpoints and exact host permissions", () => {
  assert.equal(ai.endpoint("https://api.deepseek.com").url, "https://api.deepseek.com/chat/completions");
  assert.equal(ai.endpoint("http://localhost:11434/v1/").url, "http://localhost:11434/v1/chat/completions");
  assert.equal(ai.endpoint("http://chaos:11434/v1").origin, "http://chaos/*");
  assert.equal(ai.endpoint("https://example.test/v1/chat/completions").url, "https://example.test/v1/chat/completions");
  for (const value of ["file:///etc/passwd", "https://x:y@example.test", "https://api.example.test?key=x", "http://api.example.test", "https://example.test/#abc"]) {
    assert.throws(() => ai.endpoint(value));
  }
  assert.throws(() => ai.config({ ...enabled, aiBaseUrl: "http://localhost:11434/v1" }), /HTTPS/);
});
test("Only sanitized shipping address sent; key in Authorization only", async () => {
  const result = await ai.check(enabled, order, {
    allowed: async origin => { assert.equal(origin, "https://api.deepseek.com/*"); return true; },
    fetch: async (url, opts) => {
      assert.equal(url, "https://api.deepseek.com/chat/completions");
      assert.equal(opts.redirect, "error");
      assert.equal(opts.credentials, "omit");
      assert.equal(opts.headers.Authorization, "Bearer test-secret");
      for (const secret of [order.name, order.email, order.phone, order.id, "test-secret", "kg", "raw"]) {
        assert.ok(!opts.body.includes(secret), secret);
      }
      const payload = JSON.parse(JSON.parse(opts.body).messages[1].content);
      assert.deepEqual(payload.lines, order.streetLines);
      assert.deepEqual(Object.keys(payload.address), ["street","number","extra","zip","city","region","country"]);
      return reply({ status: "review", reason: "Hausnummer trennen", suggestion });
    },
  });
  assert.equal(result.status, "review");
  assert.equal(result.suggestion.number, "7A");
});
test("Reject hidden contact details in lines, parsed parts or missing original", async () => {
  for (const o of [{ ...order, streetLines: [] }, { ...order, streetLines: ["Example Street", "private@example.test"] },
    { ...order, extra: "Test Recipient" }, { ...order, extra: "+491234567890" }, { ...order, extra: "phone 123456789" }]) {
    const result = await ai.check(enabled, o, { fetch: () => assert.fail("network called") });
    assert.equal(result.status, "unavailable");
  }
});
test("Never accept invented, dropped or modified address tokens or locality", async () => {
  for (const proposed of [
    { ...suggestion, number: "7" }, { ...suggestion, number: "7B" },
    { ...suggestion, extra: "" }, { ...suggestion, extra: "Flat 3 buzzer 6" },
    { ...suggestion, zip: "75016" }, { ...suggestion, country: "DE" },
    { ...suggestion, street: "Example\nStreet" }, { ...suggestion, number: 7 },
  ]) {
    const result = await ai.check(enabled, order, deps({ status: "ok", reason: "Test", suggestion: proposed }));
    assert.equal(result.status, "review");
    assert.equal(result.suggestion, undefined);
  }
  const slash = { ...order, streetLines: ["Via Test", "41/c", "Fabbricato A"], street: "Via Test", number: "41/c", extra: "Fabbricato A" };
  const lost = await ai.check(enabled, slash, deps({ status: "review", reason: "Test", suggestion: { street: "Via Test", number: "41c", extra: "Fabbricato A" } }));
  assert.equal(lost.suggestion, undefined);
});
test("OK remains advisory; valid restructuring requires manual review", async () => {
  assert.equal((await ai.check(enabled, order, deps({ status: "ok", reason: "OK", suggestion: null }))).status, "ok");
  const result = await ai.check(enabled, order, deps({ status: "ok", reason: "OK", suggestion }));
  assert.equal(result.status, "review");
  assert.equal(result.suggestion.number, "7A");
});
test("Malformed JSON, unknown status, HTTP and permission errors fail safely", async () => {
  const base = { allowed: async () => true };
  for (const response of [
    new Response("html"), new Response(JSON.stringify({choices:[{message:{content:"Bad JSON"}}]})),
    reply({ status: "made-up", reason: "Test" }), new Response("", {status:401}),
    new Response("", {status:429}), new Response("X".repeat(70000)),
  ]) {
    const result = await ai.check(enabled, order, { ...base, fetch: async () => response });
    assert.equal(result.status, "unavailable");
    assert.equal(result.suggestion, undefined);
  }
  const denied = await ai.check(enabled, order, { allowed: async () => false, fetch: () => assert.fail("network called") });
  assert.equal(denied.status, "unavailable");
  const failed = await ai.check(enabled, order, { ...base, fetch: async () => { throw Error("secret"); } });
  assert.equal(failed.status, "unavailable");
  assert.ok(!failed.reason.includes("secret"));
});
test("Timeout aborts without exposing network errors", async () => {
  const result = await ai.check(enabled, order, { allowed: async () => true, timeout: 5,
    fetch: (_, {signal}) => new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(Error("aborted")))) });
  assert.equal(result.status, "unavailable");
  assert.match(result.reason, /Zeitlimit/);
});

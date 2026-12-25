// The AI service is always replaced by a fake here: no key, no network call.
import test from "node:test";
import assert from "node:assert/strict";
import handler, { checked, facts } from "../api/ask.js";

const call = async (body, { method = "POST", ip = "10.0.0.1" } = {}) => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.body = JSON.parse(t); } };
  await handler({ method, body, headers: { "x-forwarded-for": ip } }, res);
  return res;
};
const fake = (content, ok = true, status = 200) => { const calls = []; globalThis.fetch = async (url, o) => { calls.push({ url, body: JSON.parse(o.body), auth: o.headers.Authorization }); return { ok, status, json: async () => ({ choices: [{ message: { content } }] }) }; }; return calls; };
const on = () => { process.env.GROQ_API_KEY = "test-only"; process.env.GROQ_MODEL = "test-model"; };
const off = () => { delete process.env.GROQ_API_KEY; delete process.env.GROQ_MODEL; };

test("off without settings", async () => {
  off(); const calls = fake("x");
  assert.deepEqual((await call(null, { method: "GET" })).body, { ai: false });
  assert.equal((await call({ jobs: [171] })).body.mode, "plain");
  assert.equal(calls.length, 0);
});
test("answer built from published facts, private details removed", async () => {
  on(); const calls = fake("- Le métier de vétérinaire demande de longues études [1].\n- Une école secrète existe.\n- Voir [9].");
  const res = await call({ question: "je m'appelle Léa Martin, 06 12 34 56 78, je suis une fille marocaine, animaux", lang: "fr", jobs: [171], courses: [] }, { ip: "10.0.0.2" });
  assert.equal(res.body.mode, "live");
  assert.equal(res.body.answer, "- Le métier de vétérinaire demande de longues études [1].");
  const sent = JSON.stringify(calls[0].body);
  assert.equal(calls[0].body.model, "test-model");
  assert.match(sent, /vétérinaire/); assert.match(sent, /animaux/);
  assert.doesNotMatch(calls[0].body.messages[1].content, /l[ée]a|martin|06 12|fille|marocain/i);
  assert.equal(res.headers["Set-Cookie"], undefined);
});
test("uncited, failing or missing answers fall back", async () => {
  on();
  fake("Une phrase sans source."); assert.equal((await call({ jobs: [171] }, { ip: "10.0.0.3" })).body.reason, "unsourced");
  fake("", false, 500); assert.equal((await call({ jobs: [171] }, { ip: "10.0.0.3" })).body.reason, "upstream");
  globalThis.fetch = async () => { throw new Error("down"); }; assert.equal((await call({ jobs: [171] }, { ip: "10.0.0.3" })).body.reason, "error");
  assert.equal((await call({ jobs: [999999999, "x"] }, { ip: "10.0.0.3" })).statusCode, 400);
});
test("five tries a day per visitor", async () => {
  on(); fake("- ok [1]");
  for (let i = 0; i < 5; i++) assert.equal((await call({ jobs: [171] }, { ip: "10.0.0.4" })).body.mode, "live");
  assert.equal((await call({ jobs: [171] }, { ip: "10.0.0.4" })).statusCode, 429);
  assert.equal((await call({ jobs: [171] }, { ip: "10.0.0.5" })).body.mode, "live");
});
test("citation check", () => {
  assert.equal(checked("- a [1]\n- b [3]\n- c https://x.fr [1]\n- d", 2), "- a [1]");
  assert.equal(facts([171], [2246]).length, 2);
});

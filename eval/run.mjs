// Compares search methods on eval/questions.json. Usage: node eval/run.mjs [dev|test] [--export|--write]. Author: Youssouf SAOULI
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { bm25, tfidf, count } from "../pipeline/index.mjs";
import { openIndex, readQuery, lexicalScores, search, RULES } from "../web/js/search.js";

const root = new URL("../", import.meta.url), read = p => JSON.parse(readFileSync(new URL(p, root)));
const corpus = read("data/tmp/corpus.json"), questions = read("eval/questions.json");
const split = process.argv[2] || "dev", NAMES = ["jobs", "courses"];
const indexes = Object.fromEntries(NAMES.map(n => [n, { bm25: openIndex(bm25(corpus[n])), tfidf: openIndex(tfidf(corpus[n])) }]));

if (process.argv.includes("--export")) {
  for (const n of NAMES) {
    const { vocab, idf } = indexes[n].bm25, row = [], col = [], value = [];
    count(corpus[n]).forEach((tf, d) => tf.forEach((v, t) => { row.push(d); col.push(vocab.get(t)); value.push(v); }));
    writeFileSync(new URL(`data/tmp/counts-${n}.json`, root), JSON.stringify({ row, col, value, idf, shape: [corpus[n].length, vocab.size] }));
  }
  process.exit();
}

const lsa = existsSync(new URL("data/tmp/lsa-jobs.json", root)) ? Object.fromEntries(NAMES.map(n => [n, read(`data/tmp/lsa-${n}.json`)])) : null;
const order = scores => [...scores].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([d]) => d);
function semantic(name, query) {
  const { vocab, idf } = indexes[name].bm25, v = new Array(lsa[name].docs[0].length).fill(0);
  const add = (t, w) => { const i = vocab.get(t); if (i !== undefined && w) lsa[name].terms[i].forEach((x, k) => { v[k] += w * idf[i] * x; }); };
  query.typed.forEach((q, t) => add(t, q.weight)); query.extra.forEach((w, t) => add(t, w));
  return new Map(lsa[name].docs.map((doc, d) => [d, doc.reduce((s, x, k) => s + x * v[k], 0)]));
}
function fuse(a, b, k = 20) {
  const out = new Map();
  for (const list of [a, b]) list.slice(0, 100).forEach((d, i) => out.set(d, (out.get(d) || 0) + 1 / (k + i + 1)));
  return order(out);
}
const bare = { ...RULES, added: 0 };
const methods = {
  "TF-IDF cosine": (n, q) => order(lexicalScores(indexes[n].tfidf, readQuery(indexes[n].bm25, q.q, q.lang))),
  "BM25F without the everyday-word lexicon": (n, q) => order(lexicalScores(indexes[n].bm25, readQuery(indexes[n].bm25, q.q, q.lang, bare))),
  "BM25F": (n, q) => order(lexicalScores(indexes[n].bm25, readQuery(indexes[n].bm25, q.q, q.lang))),
  ...(lsa && {
    "LSA (150 dimensions)": (n, q) => order(semantic(n, readQuery(indexes[n].bm25, q.q, q.lang))),
    "BM25F + LSA (rank fusion)": (n, q) => fuse(methods["BM25F"](n, q), methods["LSA (150 dimensions)"](n, q)),
  }),
};

function measure(ranked, relevant) {
  const hit = ranked.slice(0, 10).map(id => relevant.has(id) ? 1 : 0), first = hit.indexOf(1);
  const dcg = hit.reduce((s, h, i) => s + h / Math.log2(i + 2), 0);
  const ideal = Array.from({ length: Math.min(10, relevant.size) }, (_, i) => 1 / Math.log2(i + 2)).reduce((a, b) => a + b, 0);
  return { hit5: hit.slice(0, 5).some(Boolean) ? 1 : 0, mrr10: first < 0 ? 0 : 1 / (first + 1), ndcg10: dcg / ideal,
    recall10: hit.reduce((a, b) => a + b, 0) / Math.min(10, relevant.size) };
}
const mean = rows => Object.fromEntries(Object.keys(rows[0]).map(k => [k, +(rows.reduce((s, r) => s + r[k], 0) / rows.length).toFixed(3)]));
const sets = {
  jobs: questions.jobs.filter(q => q.split === split).map(q => ({ ...q, relevant: new Set(q.jobs) })),
  courses: questions.courses.filter(q => q.split === split).map(q => ({ ...q, relevant: new Set(corpus.courses.filter(c => new RegExp(q.match, "i").test(c.title)).map(c => c.id)) })),
};
const report = { split, sizes: { jobs: sets.jobs.length, courses: sets.courses.length }, methods: {} };
for (const [name, run] of Object.entries(methods)) {
  report.methods[name] = {};
  for (const n of NAMES) report.methods[name][n] = mean(sets[n].map(q => measure(run(n, q).map(d => corpus[n][d].id), q.relevant)));
  console.log(name.padEnd(42), NAMES.map(n => `${n} ${JSON.stringify(report.methods[name][n])}`).join("  "));
}

// The rule that answers "nothing found", or warns that the match is loose
const state = q => { const s = NAMES.map(n => search(indexes[n].bm25, q.q, q.lang).state); return s.includes("match") ? "match" : s.includes("loose") ? "loose" : "none"; };
const tally = list => list.reduce((t, q) => { t[state(q)]++; return t; }, { match: 0, loose: 0, none: 0 });
const none = questions.none.filter(q => q.split === split), asked = [...sets.jobs, ...sets.courses];
report.states = { offTopic: tally(none), onTopic: tally(asked) };
console.log("off-topic questions", report.states.offTopic, none.filter(q => state(q) === "match").map(q => q.q));
console.log("real questions", report.states.onTopic, asked.filter(q => state(q) !== "match").map(q => `${q.q} [${state(q)}]`));
if (process.argv.includes("--misses")) for (const n of NAMES) for (const q of sets[n]) {
  const top = methods.BM25F(n, q).slice(0, 5).map(d => corpus[n][d]);
  if (!top.some(d => q.relevant.has(d.id))) console.log(" miss", n, q.q, "->", top.map(d => d.title).join(" | "));
}
if (process.argv.includes("--write")) writeFileSync(new URL(`eval/results-${split}.json`, root), JSON.stringify(report, null, 1) + "\n");

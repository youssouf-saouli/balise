// Builds the search indexes from data/tmp/corpus.json. Author: Youssouf SAOULI
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { terms } from "../web/js/text.js";

const root = new URL("../", import.meta.url);
export const FIELDS = { title: 6, alt: 3, tags: 2, summary: 0.5, body: 0.4 };

// Weighted term counts per document
export function count(docs, fields = FIELDS) {
  return docs.map(doc => {
    const tf = new Map();
    for (const [field, weight] of Object.entries(fields)) if (weight) for (const t of terms(doc[field] || "")) tf.set(t, (tf.get(t) || 0) + weight);
    return tf;
  });
}

function assemble(docs, counts, impact) {
  const df = new Map();
  counts.forEach(tf => tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
  const vocab = [...df.keys()].sort(), at = new Map(vocab.map((t, i) => [t, i]));
  const idf = vocab.map(t => Math.log(1 + (docs.length - df.get(t) + 0.5) / (df.get(t) + 0.5)));
  const post = vocab.map(() => []), last = vocab.map(() => 0);
  counts.forEach((tf, d) => {
    const value = impact(tf, t => idf[at.get(t)]);
    for (const t of tf.keys()) {
      const i = at.get(t), v = Math.round(100 * value(t));
      if (v > 0) { post[i].push(d - last[i], v); last[i] = d; }
    }
  });
  return { ids: docs.map(d => d.id), terms: vocab.join(" "), idf: idf.map(v => +v.toFixed(2)), post };
}

export function bm25(docs, { fields = FIELDS, k1 = 2.5, b = 0.5 } = {}) {
  const counts = count(docs, fields), size = counts.map(tf => [...tf.values()].reduce((a, v) => a + v, 0));
  const mean = size.reduce((a, v) => a + v, 0) / docs.length;
  let d = 0;
  return assemble(docs, counts, (tf, idf) => {
    const norm = k1 * (1 - b + b * size[d++] / mean);
    return t => idf(t) * tf.get(t) * (k1 + 1) / (tf.get(t) + norm);
  });
}

// Baseline: TF-IDF with cosine normalisation, no field weights
export function tfidf(docs) {
  const plain = Object.fromEntries(Object.keys(FIELDS).map(f => [f, 1]));
  return assemble(docs, count(docs, plain), (tf, idf) => {
    const w = t => (1 + Math.log(tf.get(t))) * idf(t);
    const length = Math.sqrt([...tf.keys()].reduce((a, t) => a + w(t) ** 2, 0)) || 1;
    return t => 100 * w(t) / length;
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const corpus = JSON.parse(readFileSync(new URL("data/tmp/corpus.json", root)));
  for (const name of ["jobs", "courses"]) {
    const text = JSON.stringify(bm25(corpus[name]));
    writeFileSync(new URL(`web/data/index-${name}.json`, root), text);
    console.log(name, corpus[name].length, "documents,", text.length, "bytes");
  }
}

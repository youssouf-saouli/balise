// Search engine used by the page, the server function, the tests and the evaluation. Author: Youssouf SAOULI
// No library: postings hold a precomputed BM25F impact, so a search is a few additions.
import { words, stem, terms, isStop } from "./text.js";
import { expand, isEnglishFiller } from "./lexicon.js";

export const RULES = { added: 0.5, sure: 0.6, loose: 0.4, minScore: 5, keepShare: 0.3 };

export function openIndex(raw) {
  const vocab = new Map(raw.terms.split(" ").map((t, i) => [t, i]));
  return { ids: raw.ids, idf: raw.idf, post: raw.post, vocab, maxIdf: raw.idf.reduce((a, b) => Math.max(a, b), 0) };
}

// Splits a question into weighted index terms. `typed` words count fully, `added` ones (lexicon) for less.
export function readQuery(index, text, lang, rules = RULES) {
  const { groups, matched } = rules.added ? expand(text, lang) : { groups: [], matched: new Set() };
  const typed = new Map(), extra = new Map();
  for (const w of words(text)) {
    if (isStop(w) || (lang === "en" && isEnglishFiller(w)) || (w.length < 2 && !/\d/.test(w))) continue;
    const known = matched.has(w);
    // An English word the lexicon translates is replaced, so that "pain" or "chat" is not read as French.
    typed.set(stem(w), { weight: lang === "en" && known ? 0 : 1, known: known || typed.get(stem(w))?.known,
      missing: !known && !index.vocab.has(stem(w)), word: w });
  }
  // A typed word absent from the data ("maths", "resto") hands its full weight to its ONISEP equivalent.
  for (const { keys, value } of groups) {
    const weight = lang === "en" || !keys.some(k => index.vocab.has(stem(k))) ? 1 : rules.added;
    for (const t of terms(value)) if (!typed.get(t)?.weight) extra.set(t, Math.max(weight, extra.get(t) || 0));
  }
  return { typed, extra };
}

export function lexicalScores(index, query) {
  const scores = new Map();
  const add = (term, weight) => {
    const id = index.vocab.get(term);
    if (id === undefined || !weight) return;
    const list = index.post[id];
    for (let i = 0, doc = 0; i < list.length; i += 2) {
      doc += list[i];
      scores.set(doc, (scores.get(doc) || 0) + weight * list[i + 1] / 100);
    }
  };
  for (const [term, q] of query.typed) add(term, q.weight);
  for (const [term, weight] of query.extra) add(term, weight);
  return scores;
}

function contains(index, term, doc) {
  const id = index.vocab.get(term);
  if (id === undefined) return false;
  const list = index.post[id];
  for (let i = 0, d = 0; i < list.length; i += 2) { d += list[i]; if (d === doc) return true; if (d > doc) return false; }
  return false;
}

// Share of the question, weighted by how informative each word is, that a document really covers (0 to 1).
export function confidence(index, query, doc) {
  let total = 0, found = 0;
  const viaLexicon = [...query.extra.keys()].some(t => contains(index, t, doc));
  for (const [term, q] of query.typed) {
    const id = index.vocab.get(term), weight = id === undefined ? index.maxIdf : index.idf[id];
    total += weight;
    if (contains(index, term, doc) || (q.known && viaLexicon)) found += weight;
  }
  return total ? found / total : 0;
}

// { state, hits: [{doc, score}], unknown: [typed words absent from the data] }
// state "match": the question is well covered. "loose": only part of it is, and the page says so. "none": nothing is shown.
export function search(index, text, lang = "fr", rules = RULES) {
  const query = readQuery(index, text, lang, rules), nothing = { state: "none", hits: [], unknown: [] };
  if (!query.typed.size) return nothing;
  nothing.unknown = [...query.typed.values()].filter(q => q.missing).map(q => q.word);
  const ranked = [...lexicalScores(index, query)].map(([doc, score]) => ({ doc, score })).sort((a, b) => b.score - a.score || a.doc - b.doc);
  if (!ranked.length || ranked[0].score < rules.minScore) return nothing;
  const best = Math.max(...ranked.slice(0, 5).map(r => confidence(index, query, r.doc)));
  if (best < rules.loose) return nothing;
  return { state: best < rules.sure ? "loose" : "match", unknown: nothing.unknown, hits: ranked.filter(r => r.score >= ranked[0].score * rules.keepShare) };
}

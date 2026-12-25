"""Compared method: latent semantic analysis (TF-IDF + truncated SVD). Evaluation only. Author: Youssouf SAOULI

Reads the weighted counts exported by eval/run.mjs, writes document and term vectors.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from sklearn.preprocessing import normalize
from sklearn.utils.extmath import randomized_svd

TMP = Path(__file__).resolve().parent.parent / "data" / "tmp"
DIM = int(sys.argv[1]) if len(sys.argv) > 1 else 150

for name in ("jobs", "courses"):
    data = json.loads((TMP / f"counts-{name}.json").read_text("utf-8"))
    matrix = csr_matrix((np.log1p(data["value"]), (data["row"], data["col"])), shape=data["shape"])
    matrix = normalize(matrix.multiply(np.array(data["idf"])).tocsr())
    u, s, vt = randomized_svd(matrix, n_components=DIM, random_state=0)
    docs = normalize(u * s)
    json.dump({"docs": docs.round(4).tolist(), "terms": vt.T.round(4).tolist()}, open(TMP / f"lsa-{name}.json", "w"))
    print(name, matrix.shape, "kept variance", round(float((s ** 2).sum() / matrix.multiply(matrix).sum()), 3))

// SQL tokenizer, klauza rəngli vurğulama və yuxarı səviyyəli klauza bölücü (rentgen üçün)
import { esc } from "./core.js?v=af922c09"

const KW = new Set(
  ("AND OR NOT IN IS NULL AS CASE WHEN THEN ELSE END BETWEEN LIKE ILIKE EXISTS INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE INDEX DROP ALTER ADD COLUMN " +
    "PRIMARY KEY FOREIGN REFERENCES UNIQUE DEFAULT CHECK CONSTRAINT BEGIN COMMIT ROLLBACK SAVEPOINT TRANSACTION WITH RECURSIVE UNION ALL INTERSECT EXCEPT TRUE FALSE " +
    "RETURNING CONFLICT DO NOTHING EXCLUDED EXPLAIN ANALYZE ROWS ROW RANGE GROUPS UNBOUNDED PRECEDING FOLLOWING CURRENT INTERVAL DATE TIME TIMESTAMP SERIAL BIGSERIAL INT INTEGER " +
    "SMALLINT VARCHAR CHAR CHARACTER VARYING TEXT BOOLEAN DECIMAL NUMERIC BIGINT REAL FLOAT DOUBLE PRECISION JSON JSONB UUID INET IF CASCADE RESTRICT SHOW DESCRIBE TABLES DUPLICATE " +
    "AUTO_INCREMENT ENGINE SIGNED UNSIGNED BINARY CAST COLLATE ESCAPE SOME ANY FILTER WITHIN LOCAL ZONE AT ONLY TO EXTENSION SCHEMA VIEW MATERIALIZED TEMP TEMPORARY TRUNCATE " +
    "MERGE MATCHED SIMILAR OF FOR NO ACTION OLD NEW GENERATED ALWAYS IDENTITY STORED VIRTUAL LATERAL FORMAT COSTS BUFFERS VERBOSE OFF ON_ NATURAL USING_ DATA SEPARATOR").split(" "),
)
const CLS = {
  SELECT: "k-sel", DISTINCT: "k-sel",
  FROM: "k-from",
  JOIN: "k-join", INNER: "k-join", LEFT: "k-join", RIGHT: "k-join", FULL: "k-join", OUTER: "k-join", CROSS: "k-join", NATURAL: "k-join", ON: "k-join", USING: "k-join",
  WHERE: "k-where",
  HAVING: "k-hav",
  OVER: "k-grp", WINDOW: "k-grp", ROLLUP: "k-grp", CUBE: "k-grp",
  ASC: "k-ord", DESC: "k-ord", NULLS: "k-ord",
  LIMIT: "k-lim", OFFSET: "k-lim", FETCH: "k-lim",
}
const BY = { GROUP: "k-grp", PARTITION: "k-grp", ORDER: "k-ord" }
const NOTFN = new Set(["IN", "VALUES", "EXISTS", "AS", "ON", "USING", "OVER", "AND", "OR", "NOT", "INTO", "TABLE", "FILTER", "WITHIN", "ANY", "SOME", "ALL", "KEY", "REFERENCES", "UNIQUE", "CHECK", "WINDOW", "FROM", "JOIN", "WHERE", "SELECT"])

export function tokenize(src) {
  const out = []
  let i = 0
  const n = src.length
  while (i < n) {
    const c = src[i]
    let j = i + 1,
      t = "o"
    if (/\s/.test(c)) {
      while (j < n && /\s/.test(src[j])) j++
      t = "ws"
    } else if (c === "-" && src[i + 1] === "-") {
      while (j < n && src[j] !== "\n") j++
      t = "c"
    } else if (c === "/" && src[i + 1] === "*") {
      j = src.indexOf("*/", i + 2)
      j = j < 0 ? n : j + 2
      t = "c"
    } else if (c === "'" || ((c === "E" || c === "e") && src[i + 1] === "'")) {
      j = c === "'" ? i + 1 : i + 2
      while (j < n) {
        if (src[j] === "\\" && c !== "'") { j += 2; continue }
        if (src[j] === "'") { if (src[j + 1] === "'") { j += 2; continue } j++; break }
        j++
      }
      t = "s"
    } else if (c === "$" && /^\$[A-Za-z_]*\$/.test(src.slice(i))) {
      const tag = src.slice(i).match(/^\$[A-Za-z_]*\$/)[0]
      const e = src.indexOf(tag, i + tag.length)
      j = e < 0 ? n : e + tag.length
      t = "s"
    } else if (c === '"' || c === "`") {
      j = src.indexOf(c, i + 1)
      j = j < 0 ? n : j + 1
      t = "qi"
    } else if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
      while (j < n && /[0-9.eE]/.test(src[j])) j++
      t = "n"
    } else if (/[A-Za-z_À-ɏəƏ]/.test(c)) {
      while (j < n && /[A-Za-z0-9_$À-ɏəƏ]/.test(src[j])) j++
      t = "w"
    } else if (c === "\\" && /[a-z?]/i.test(src[i + 1] || "")) {
      while (j < n && /\S/.test(src[j])) j++
      t = "meta"
    } else if (c === "(" || c === ")" || c === "," || c === ";") {
      t = c
    } else {
      while (j < n && /[<>=!|:+\-*/%~^&@#?]/.test(src[j]) && /[<>=!|:+\-*/%~^&@#?]/.test(c)) j++
      t = "o"
    }
    out.push({ t, v: src.slice(i, j), i })
    i = j
  }
  return out
}

const nextWord = (toks, k) => {
  for (let m = k + 1; m < toks.length; m++) {
    if (toks[m].t === "ws" || toks[m].t === "c") continue
    return toks[m]
  }
  return null
}

export function highlight(src) {
  const toks = tokenize(src)
  let html = ""
  let pending = null
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k]
    const v = esc(tk.v)
    if (tk.t === "w") {
      const U = tk.v.toUpperCase()
      if (pending && U === "BY") {
        html += `<span class="${pending}">${v}</span>`
        pending = null
        continue
      }
      const nw = nextWord(toks, k)
      if (BY[U] && nw && nw.v.toUpperCase() === "BY") {
        pending = BY[U]
        html += `<span class="${pending}">${v}</span>`
        continue
      }
      if (CLS[U]) html += `<span class="${CLS[U]}">${v}</span>`
      else if (nw && nw.v === "(" && !NOTFN.has(U) && toks[k + 1]?.v === "(") html += `<span class="f">${v}</span>`
      else if (KW.has(U)) html += `<span class="k">${v}</span>`
      else html += v
    } else if (tk.t === "s") html += `<span class="s">${v}</span>`
    else if (tk.t === "n") html += `<span class="n">${v}</span>`
    else if (tk.t === "c") html += `<span class="c">${v}</span>`
    else if (tk.t === "meta") html += `<span class="k-from">${v}</span>`
    else if (tk.t === "o") html += `<span class="o">${v}</span>`
    else html += v
  }
  return html
}

// ---------- yuxarı səviyyəli klauzalar ----------
// Nəticə: { ok, kind, parts: {select, from, where, group, having, order, limit, offset}, distinct, ranges }
const STARTS = ["SELECT", "FROM", "WHERE", "GROUP", "HAVING", "WINDOW", "ORDER", "LIMIT", "OFFSET", "FETCH"]
export function stripComments(sql) {
  return tokenize(sql)
    .filter((t) => t.t !== "c")
    .map((t) => t.v)
    .join("")
}
export function statements(sql) {
  // nöqtəli vergülə görə böl (sətirlər və mötərizələr nəzərə alınır)
  const toks = tokenize(sql)
  const res = []
  let cur = "",
    depth = 0
  for (const t of toks) {
    if (t.t === "(") depth++
    if (t.t === ")") depth--
    if (t.t === ";" && depth <= 0) {
      if (cur.trim()) res.push(cur.trim())
      cur = ""
      continue
    }
    cur += t.v
  }
  if (stripComments(cur).trim()) res.push(cur.trim())
  return res.filter((s) => stripComments(s).trim())
}

export function splitClauses(sql) {
  const src = stripComments(sql).trim().replace(/;\s*$/, "")
  const toks = tokenize(src)
  let depth = 0
  const marks = []
  let first = null
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k]
    if (tk.t === "(") depth++
    else if (tk.t === ")") depth--
    if (tk.t !== "w" || depth !== 0) continue
    const U = tk.v.toUpperCase()
    if (!first) first = U
    if (["UNION", "INTERSECT", "EXCEPT"].includes(U)) return { ok: false, why: "set" }
    if (STARTS.includes(U)) {
      if ((U === "GROUP" || U === "ORDER") && nextWord(toks, k)?.v.toUpperCase() !== "BY") continue
      if (U === "FETCH" && marks.some((m) => m.k === "FETCH")) continue
      marks.push({ k: U, i: tk.i })
    }
  }
  if (first === "WITH") return { ok: false, why: "cte", src }
  if (first !== "SELECT" || !marks.length || marks[0].k !== "SELECT") return { ok: false, why: "notselect" }
  const parts = {},
    ranges = {}
  for (let m = 0; m < marks.length; m++) {
    const a = marks[m],
      b = marks[m + 1]
    const seg = src.slice(a.i, b ? b.i : src.length)
    const key = { SELECT: "select", FROM: "from", WHERE: "where", GROUP: "group", HAVING: "having", WINDOW: "window", ORDER: "order", LIMIT: "limit", OFFSET: "offset", FETCH: "fetch" }[a.k]
    if (parts[key] !== undefined) return { ok: false, why: "dup" }
    parts[key] = seg.replace(/^(SELECT|FROM|WHERE|GROUP\s+BY|HAVING|WINDOW|ORDER\s+BY|LIMIT|OFFSET|FETCH)\s*/i, "").trim()
    ranges[key] = [a.i, b ? b.i : src.length]
  }
  let distinct = false
  if (/^DISTINCT\b/i.test(parts.select || "")) {
    distinct = true
    parts.select = parts.select.replace(/^DISTINCT\s+/i, "")
    if (/^ON\s*\(/i.test(parts.select)) return { ok: false, why: "distincton" }
  }
  if (!parts.from) return { ok: false, why: "nofrom" }
  return { ok: true, src, parts, ranges, distinct }
}

// vergüllə böl (yuxarı səviyyədə)
export function splitList(s) {
  const toks = tokenize(s)
  const out = []
  let cur = "",
    depth = 0
  for (const t of toks) {
    if (t.t === "(") depth++
    if (t.t === ")") depth--
    if (t.t === "," && depth === 0) {
      out.push(cur.trim())
      cur = ""
      continue
    }
    cur += t.v
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}
// "expr AS alias" → {expr, alias}
export function selItem(s) {
  const m = s.match(/^([\s\S]+?)\s+AS\s+("?[A-Za-z_][\w$]*"?)$/i)
  if (m) return { expr: m[1].trim(), alias: m[2].replace(/"/g, "") }
  const col = s.trim().match(/(?:^|\.)("?[A-Za-z_][\w$]*"?)$/)
  return { expr: s.trim(), alias: /^[\w."]+$/.test(s.trim()) && col ? col[1].replace(/"/g, "") : null }
}

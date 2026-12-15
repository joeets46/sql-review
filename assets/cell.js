// Canlı SQL hüceyrəsi: redaktor (rəngli), işlətmə, nəticə cədvəli, xəta izahı, "əvvəl təxmin et", rentgen, plan
import { $, esc, md, h, toast, progress, saveProgress } from "./core.js?v=af922c09"
import { highlight, splitClauses } from "./sqlhl.js?v=af922c09"
import * as DB from "./db.js?v=af922c09"

let uid = 0
const ICON = {
  run: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/></svg>',
  xray: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16"/></svg>',
  plan: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/><path d="M12 7v4M12 11l-6 6M12 11l6 6"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h11a5 5 0 0 1 0 10H8"/><path d="m8 4-4 4 4 4"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  dry: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/></svg>',
}

// ---------- nəticə cədvəli ----------
export function fmt(v, type) {
  if (v === null || v === undefined) return '<span class="nul">NULL</span>'
  if (typeof v === "boolean") return `<span class="bool-${v ? "t" : "f"}">${v}</span>`
  if (typeof v === "object") {
    if (Array.isArray(v)) return esc("{" + v.map((x) => (x === null ? "NULL" : typeof x === "object" ? JSON.stringify(x) : x)).join(",") + "}")
    if (v instanceof Uint8Array) return "\\x" + [...v].map((b) => b.toString(16).padStart(2, "0")).join("")
    return `<span class="json">${esc(JSON.stringify(v))}</span>`
  }
  return esc(String(v))
}
export function grid(res, o = {}) {
  const max = o.max || 500
  const rows = res.rows.slice(0, max)
  const head = res.fields
    .map((f, j) => `<th scope="col" class="${o.colClass ? o.colClass(j, f) : ""}">${esc(f.name)}<small>${DB.TYPE[f.type] || ""}</small></th>`)
    .join("")
  const body = rows
    .map((r, i) => {
      const cls = o.rowClass ? o.rowClass(i, r) : ""
      return `<tr class="${cls}"><td class="rn">${i + 1}</td>${r.map((v, j) => `<td class="${DB.isNumType(res.fields[j]?.type) ? "num" : ""} ${o.colClass ? o.colClass(j, res.fields[j]) : ""}">${fmt(v, res.fields[j]?.type)}</td>`).join("")}</tr>`
    })
    .join("")
  const more = res.rows.length > max ? `<div class="empty-res">… daha ${res.rows.length - max} sətir göstərilmir</div>` : ""
  return `<div class="grid-wrap" tabindex="0" role="region" aria-label="Nəticə cədvəli, ${res.rows.length} sətir"><table class="grid"><thead><tr><th class="rn" scope="col">#</th>${head}</tr></thead><tbody>${body}</tbody></table></div>${more}`
}
const cmdSay = (r) => {
  const n = r.affected
  const map = { INSERT: `${n} sətir əlavə olundu`, UPDATE: `${n} sətir dəyişdi`, DELETE: `${n} sətir silindi`, BEGIN: "tranzaksiya başladı", START: "tranzaksiya başladı", COMMIT: "COMMIT: dəyişikliklər qalıcı oldu", END: "COMMIT", ROLLBACK: "ROLLBACK: dəyişikliklər geri qaytarıldı", CREATE: "yaradıldı", DROP: "silindi", ALTER: "dəyişdirildi", TRUNCATE: "cədvəl boşaldıldı", SET: "parametr dəyişdi", DO: "blok icra olundu", SAVEPOINT: "savepoint", EXPLAIN: "plan" }
  return map[r.cmd] || `${r.cmd || "OK"}`
}
export function renderResults(out) {
  const { results, ms } = out
  const sel = results.filter((r) => r.fields.length)
  let html = ""
  const lines = results.filter((r) => !r.fields.length || r.note)
  const lastSel = sel[sel.length - 1]
  const status = lastSel ? `<span class="ok">✓ ${lastSel.rows.length} sətir</span>` : `<span class="ok">✓ ${cmdSay(results[results.length - 1] || {})}</span>`
  html += `<div class="c-status">${status}<span>${ms < 1 ? "<1" : Math.round(ms)} ms</span>${results.length > 1 ? `<span>${results.length} əmr</span>` : ""}</div>`
  if (results.length > 1 || lines.length) {
    html += `<div class="multi-res">${results
      .map((r) => (r.fields.length ? (r.note ? `<div class="mr-line"><b>${esc(r.note)}</b></div>` : "") + (r === lastSel || r.note ? "" : `<div class="mr-line">${r.cmd}: <b>${r.rows.length} sətir</b></div>`) + (r.note ? grid(r) : "") : `<div class="mr-line">${r.cmd}: <b>${esc(r.note || cmdSay(r))}</b></div>`))
      .join("")}</div>`
  }
  if (lastSel && !lastSel.note) html += lastSel.rows.length ? grid(lastSel) : `<div class="empty-res">Sorğu işlədi, amma heç bir sətir şərtə uyğun gəlmədi (0 sətir). Bu da cavabdır.</div>`
  return html
}
export function renderError(e, sql) {
  const x = DB.explainError(e, sql)
  return `<div class="errbox" role="alert"><p class="pgmsg">ERROR${x.code && x.code !== "psql" ? ` ${esc(x.code)}` : ""}: ${esc(x.msg)}</p><p class="az">${md(x.az)}</p>${x.hint ? `<p class="hint">${md(x.hint)}</p>` : ""}</div>`
}

// ---------- redaktor ----------
export function editor(sql, { readonly = false, label = "SQL", onRun } = {}) {
  const id = "ed" + ++uid
  const el = h(`<div class="ed-scroll"><div class="ed-inner ed"><div class="gut" aria-hidden="true"></div><pre aria-hidden="true"></pre>${readonly ? "" : `<textarea id="${id}" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${esc(label)} (Ctrl+Enter ilə işlət)"></textarea>`}</div></div>`)
  const pre = $("pre", el),
    ta = $("textarea", el),
    gut = $(".gut", el)
  let mark = null
  const paint = () => {
    const v = ta ? ta.value : sql
    let html = highlight(v)
    if (mark && mark.pos != null && mark.pos <= v.length) {
      // xəta yerini işarələ
      const p = mark.pos - 1
      const end = (v.slice(p).match(/^[\w"'`.]+|^./) || [""])[0].length || 1
      const before = highlight(v.slice(0, p)),
        bad = esc(v.slice(p, p + end)),
        after = highlight(v.slice(p + end))
      html = before + `<span class="errmark">${bad}</span>` + after
    }
    pre.innerHTML = html + "\n"
    const n = v.split("\n").length
    gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n")
  }
  if (ta) {
    ta.value = sql
    ta.addEventListener("input", () => ((mark = null), paint()))
    ta.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.shiftKey) {
        e.preventDefault()
        onRun && onRun()
      }
    })
  }
  paint()
  return {
    el,
    get value() { return ta ? ta.value : sql },
    set value(v) { if (ta) ta.value = v; else sql = v; mark = null; paint() },
    focus() { ta && ta.focus() },
    markError(pos) { mark = { pos }; paint() },
    clearMark() { mark = null; paint() },
    ta,
  }
}

// ---------- hüceyrə ----------
const DBLABEL = { pg: ["pg", "PostgreSQL"], my: ["my", "MySQL"], both: ["pg", "PG + MySQL"], syntax: ["pg", "Sintaksis"] }
export function cell(b, ctx = {}) {
  const kind = b.db || "pg"
  const runnable = kind === "pg"
  const id = "c" + ++uid
  const tags = [
    kind !== "pg" ? `<span class="tag ${DBLABEL[kind][0]}">${DBLABEL[kind][1]}</span>` : "",
    b.plus ? '<span class="tag plus">Əlavə</span>' : "",
    b.mut ? '<span class="tag mut">Bazanı dəyişir</span>' : "",
  ].join("")
  const canXray = runnable && (b.xray || ctx.xrayAll) && (splitClauses(b.sql).ok || splitClauses(b.sql).why === "cte")
  const isSel = runnable && /^\s*(--[^\n]*\n\s*)*(SELECT|WITH)\b/i.test(b.sql) && !/\b(INSERT|UPDATE|DELETE)\b/i.test(b.sql)
  const canDry = runnable && b.mut && !/\b(BEGIN|COMMIT|ROLLBACK)\b/i.test(b.sql)
  const el = h(`<section class="cell ${kind === "syntax" ? "syntax" : ""}" id="${id}" aria-label="${esc(b.t || "SQL nümunəsi")}">
    <div class="c-head">
      <span class="c-title">${esc(b.t || (kind === "syntax" ? "Sintaksis" : "SQL"))}</span>${tags}
      <div class="c-act">
        ${runnable ? `<button type="button" class="btn sm run" data-a="run" title="Ctrl+Enter">${ICON.run}<span>${b.predict ? "Təxmin et" : "İşlət"}</span></button>` : ""}
        ${canDry ? `<button type="button" class="btn sm" data-a="dry" title="BEGIN … ROLLBACK içində işlədir: nəticəni görürsən, baza dəyişmir">${ICON.dry}<span>Sına</span></button>` : ""}
        ${canXray ? `<button type="button" class="btn sm" data-a="xray" title="Sorğunu klauza-klauza icra et">${ICON.xray}<span>Rentgen</span></button>` : ""}
        ${isSel && ctx.plan !== false ? `<button type="button" class="btn sm ghost" data-a="plan" title="EXPLAIN: icra planı">${ICON.plan}<span class="sr">Plan</span></button>` : ""}
        ${runnable ? `<button type="button" class="btn sm ghost" data-a="undo" title="İlkin mətni bərpa et" hidden>${ICON.undo}<span class="sr">Bərpa et</span></button>` : ""}
        <button type="button" class="btn sm ghost" data-a="copy" title="Kopyala">${ICON.copy}<span class="sr">Kopyala</span></button>
      </div>
    </div>
  </section>`)
  const ed = editor(b.sql, { readonly: !runnable, label: b.t || "SQL", onRun: () => go() })
  el.append(ed.el)
  if (b.note) el.append(h(`<div class="c-note">${md(b.note)}</div>`))
  if (kind === "my") el.append(h(`<div class="c-note">Bu MySQL sintaksisidir. Brauzerdəki baza PostgreSQL olduğu üçün burada işləmir. Docker-dəki MySQL-də sına (bax: <a href="#/baza/qurulum">Qurulum</a>).</div>`))
  const pred = b.predict ? h(`<div class="predict"><p class="pq">${md(b.predict.q)}</p><div class="opts" role="group" aria-label="Variantlar">${b.predict.o.map((o, i) => `<button type="button" class="opt" data-i="${i}">${md(o)}</button>`).join("")}</div><p class="verdict" aria-live="polite"></p><button type="button" class="btn sm ghost" data-a="skip" style="margin-top:6px">Təxminsiz işlət</button></div>`) : null
  if (pred) el.append(pred)
  const out = h(`<div class="c-out" aria-live="polite" hidden></div>`)
  el.append(out)
  const undoBtn = $('[data-a="undo"]', el)
  ed.ta && ed.ta.addEventListener("input", () => undoBtn && (undoBtn.hidden = ed.value === b.sql))

  let guessed = !b.predict
  async function go(mode) {
    if (!runnable) return
    if (!guessed && mode !== "force") {
      pred.scrollIntoView({ block: "nearest", behavior: "smooth" })
      $(".opt", pred).focus()
      toast("Əvvəl təxmin et: nəticə nə olacaq?")
      return
    }
    const sql = ed.value
    if (b.danger && mode !== "dry" && sql === b.sql && !confirm(`Diqqət: ${b.danger}\n\nDavam edilsin? (Sonra "Bazanı sıfırla" ilə geri qaytara bilərsən. Sadəcə baxmaq üçün "Sına" düyməsini işlət.)`)) return
    out.hidden = false
    out.innerHTML = '<div class="c-status">işləyir…</div>'
    el.classList.remove("errd", "ran")
    ed.clearMark()
    try {
      let res
      if (mode === "dry") {
        await DB.run("BEGIN", { silent: true })
        try { res = await DB.run(sql, { silent: true }) } finally { await DB.run("ROLLBACK", { silent: true }) }
      } else res = await DB.run(sql)
      out.innerHTML = (mode === "dry" ? '<div class="c-status" style="color:var(--warn)">Sınaq: BEGIN … ROLLBACK, baza dəyişmədi</div>' : "") + renderResults(res)
      el.classList.add("ran")
      ctx.onResult && ctx.onResult(res, sql)
    } catch (e) {
      out.innerHTML = renderError(e, sql)
      el.classList.add("errd")
      if (e.position) ed.markError(+e.position)
      ctx.onError && ctx.onError(e, sql)
    }
  }
  el.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a
    const opt = e.target.closest(".opt")
    if (opt && pred && !guessed) {
      const i = +opt.dataset.i
      guessed = true
      $$opts(pred).forEach((o, k) => {
        o.disabled = true
        if (k === b.predict.a) o.classList.add("right")
        else if (k === i) o.classList.add("wrong")
      })
      const ok = i === b.predict.a
      $(".verdict", pred).innerHTML = `<b class="${ok ? "ok" : "no"}">${ok ? "Düz tapdın!" : "Yox."}</b> ${md(b.predict.why || "")}`
      $('[data-a="skip"]', pred).hidden = true
      $('[data-a="run"] span', el).textContent = "İşlət"
      const P = progress()
      if (ctx.key) {
        P.pred[ctx.key] = ok
        saveProgress()
      }
      go("force")
      return
    }
    if (!a) return
    if (a === "run") go()
    if (a === "skip") {
      guessed = true
      pred.remove()
      $('[data-a="run"] span', el).textContent = "İşlət"
      go("force")
    }
    if (a === "dry") {
      guessed = true
      go("dry")
    }
    if (a === "undo") {
      ed.value = b.sql
      undoBtn.hidden = true
    }
    if (a === "copy") {
      try {
        await navigator.clipboard.writeText(ed.value)
        toast("Kopyalandı")
      } catch {
        toast("Kopyalamaq alınmadı")
      }
    }
    if (a === "xray") {
      const { xray } = await import("./xray.js?v=af922c09")
      xray(el, ed.value)
    }
    if (a === "plan") showPlan(el, ed.value)
  })
  return { el, ed, run: go, block: b }
}
const $$opts = (p) => [...p.querySelectorAll(".opt")]

// ---------- EXPLAIN ağacı ----------
export async function showPlan(el, sql, analyze = false) {
  let box = $(".planbox", el)
  if (box) box.remove()
  box = h(`<div class="planbox xray"><div class="xr-ctl" style="padding:10px 14px 0"><b>İcra planı (EXPLAIN)</b><label class="small"><input type="checkbox" ${analyze ? "checked" : ""} data-an> ANALYZE: həqiqətən işlət və real vaxtı göstər</label><button class="btn sm ghost" data-close>Bağla ✕</button></div><div class="plan"></div></div>`)
  el.append(box)
  $("[data-close]", box).onclick = () => box.remove()
  $("[data-an]", box).onchange = (e) => showPlan(el, sql, e.target.checked)
  try {
    const p = await DB.explain(sql, analyze)
    $(".plan", box).innerHTML = `<ul class="ptree">${planLi(p.Plan, p.Plan["Total Cost"])}</ul>` + `<p class="small muted" style="margin:10px 0 0">Ağacı aşağıdan yuxarı oxu: əvvəl yarpaqlar (cədvəl oxunuşu) işləyir, nəticə yuxarı ötürülür. <b style="color:var(--k-where)">Seq Scan</b> bütün cədvəli oxuyur, <b style="color:var(--k-sel)">Index Scan</b> indeksdən istifadə edir. Kiçik cədvəllərdə Seq Scan normaldır.${p["Execution Time"] ? ` Real icra vaxtı: <b>${p["Execution Time"].toFixed(3)} ms</b>.` : ""}</p>`
  } catch (e) {
    $(".plan", box).innerHTML = renderError(e, sql)
  }
}
const NODE_AZ = { "Seq Scan": "bütün cədvəli ardıcıl oxu", "Index Scan": "indeks ilə tap, sonra cədvəldən oxu", "Index Only Scan": "yalnız indeksdən oxu", "Bitmap Heap Scan": "indeksdən tapılan səhifələri oxu", "Bitmap Index Scan": "indeksdə uyğun sətirləri işarələ", "Hash Join": "kiçik tərəfdən hash cədvəli qur, digərini onunla tutuşdur", "Nested Loop": "hər sətir üçün digər tərəfi gəz", "Merge Join": "iki sıralı siyahını birləşdir", Hash: "hash cədvəli qur", Sort: "sırala", Aggregate: "aqreqat hesabla", HashAggregate: "hash ilə qruplaşdır", GroupAggregate: "sıralı qruplaşdır", Limit: "ilk N sətri saxla", WindowAgg: "pəncərə funksiyası", Unique: "təkrarları at", Materialize: "nəticəni yaddaşda saxla", "CTE Scan": "CTE nəticəsini oxu", "Subquery Scan": "alt sorğunun nəticəsini oxu", Result: "nəticə", Append: "nəticələri ard-arda birləşdir", Memoize: "təkrar axtarışları yadda saxla", "Incremental Sort": "hissə-hissə sırala", "Function Scan": "funksiya nəticəsini oxu", "Values Scan": "VALUES siyahısını oxu", ModifyTable: "cədvəli dəyiş" }
function planLi(n, total) {
  const t = n["Node Type"]
  const cls = /Seq Scan/.test(t) ? "seq" : /Index/.test(t) ? "idx" : /Join|Nested/.test(t) ? "join" : /Agg|Group|Window|Unique/.test(t) ? "agg" : /Sort/.test(t) ? "sort" : ""
  const det = [
    n["Relation Name"] ? `cədvəl: ${n["Relation Name"]}${n.Alias && n.Alias !== n["Relation Name"] ? " " + n.Alias : ""}` : "",
    n["Index Name"] ? `indeks: ${n["Index Name"]}` : "",
    n["Index Cond"] ? `şərt: ${n["Index Cond"]}` : "",
    n.Filter ? `filtr: ${n.Filter}` : "",
    n["Hash Cond"] ? `birləşmə: ${n["Hash Cond"]}` : "",
    n["Join Filter"] ? `birləşmə filtri: ${n["Join Filter"]}` : "",
    n["Sort Key"] ? `sıralama: ${n["Sort Key"].join(", ")}` : "",
    n["Group Key"] ? `qrup: ${n["Group Key"].join(", ")}` : "",
    n.Strategy && n["Node Type"] === "Aggregate" ? `strategiya: ${n.Strategy}` : "",
  ].filter(Boolean)
  const real = n["Actual Rows"] !== undefined ? ` · real: ${n["Actual Rows"]} sətir, ${n["Actual Total Time"]?.toFixed(3)} ms` : ""
  const pct = Math.max(2, Math.min(100, (n["Total Cost"] / (total || 1)) * 100))
  const kids = (n.Plans || []).map((c) => planLi(c, total)).join("")
  return `<li><div class="pnode ${cls}"><div class="pt">${esc(t)}${n["Join Type"] ? " (" + esc(n["Join Type"]) + ")" : ""}</div><div class="pd">${esc(NODE_AZ[t] || "")}</div>${det.map((d) => `<div class="pd">${esc(d)}</div>`).join("")}<div class="pd">təxmini: ${n["Plan Rows"]} sətir, xərc ${n["Total Cost"]}${real}</div><div class="pbar" style="width:${pct}%"></div></div>${kids ? `<ul>${kids}</ul>` : ""}</li>`
}

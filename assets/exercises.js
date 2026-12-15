// Tapşırıqlar: avtomatik yoxlama (nəticə müqayisəsi), mərhələli ipucları, həll, alternativ həllər
import { $, $$, esc, md, h, progress, saveProgress, toast } from "./core.js?v=82094455"
import { editor, grid, renderError, renderResults } from "./cell.js?v=82094455"
import { highlight, statements, stripComments } from "./sqlhl.js?v=82094455"
import * as DB from "./db.js?v=82094455"

const TXCTL = /^(BEGIN|START\s+TRANSACTION|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/i
const norm = (v) => {
  if (v === null || v === undefined) return "∅"
  if (typeof v === "number") return String(Math.round(v * 100) / 100)
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)) return String(Math.round(parseFloat(v) * 100) / 100)
  if (typeof v === "object") return JSON.stringify(v)
  return String(v)
}
const rowKey = (r) => r.map(norm).join("\u0001")
// boş yoxlama: rəqəmləri tam ədədə yuvarlaqlaşdırır (ROUND unudulubsa "az qaldı" demək üçün)
const loose = (v) => (typeof v === "number" || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)) ? String(Math.round(+v)) : norm(v))
const looseKey = (r) => r.map(loose).join("\u0001")
const sameBag = (a, b, key) => { const x = a.map(key).sort(), y = b.map(key).sort(); return x.length === y.length && x.every((k, i) => k === y[i]) }

// sorğunu tranzaksiya içində işlət və son nəticəni qaytar
async function runIsolated(sql, check) {
  const clean = statements(sql).filter((s) => !TXCTL.test(stripComments(s).trim())).join(";\n")
  if (!clean.trim()) throw Object.assign(new Error("Boş sorğu"), { code: "empty" })
  await DB.run("BEGIN", { silent: true })
  try {
    const r = await DB.run(clean, { silent: true })
    let last = [...r.results].reverse().find((x) => x.fields.length) || r.results[r.results.length - 1]
    if (check) {
      const c = await DB.run(check, { silent: true })
      last = c.results[c.results.length - 1]
    }
    return { res: last, all: r }
  } finally {
    await DB.run("ROLLBACK", { silent: true })
  }
}

export function compare(user, exp, x) {
  const out = { ok: false, level: "no", msg: "" }
  if (!user.fields.length) return { ...out, msg: "Sorğu cədvəl qaytarmadı. SELECT yazmısan?" }
  // sütunları adla uyğunlaşdır (mümkün olsa)
  const en = exp.fields.map((f) => f.name.toLowerCase())
  const un = user.fields.map((f) => f.name.toLowerCase())
  let map = null
  if (en.every((n) => un.includes(n))) map = en.map((n) => un.indexOf(n))
  const extra = user.fields.length - exp.fields.length
  if (!map) {
    if (user.fields.length !== exp.fields.length) return { ...out, msg: `Sütun sayı fərqlidir: səndə <b>${user.fields.length}</b>, gözlənilən <b>${exp.fields.length}</b> (${en.map((n) => `<code>${esc(n)}</code>`).join(", ")}).` }
    map = exp.fields.map((_, i) => i)
  }
  const uRows = user.rows.map((r) => map.map((j) => r[j]))
  if (uRows.length !== exp.rows.length) return { ...out, msg: `Sətir sayı fərqlidir: səndə <b>${uRows.length}</b>, gözlənilən <b>${exp.rows.length}</b>. Şərtləri (WHERE, JOIN, LIMIT) yoxla.` }
  // sıra yoxlaması: okey verilibsə, yalnız sıralama açarı sütunlarının ardıcıllığı yoxlanır (bərabər dəyərlərdə istənilən sıra düzdür)
  const ki = x.okey ? x.okey.map((n) => en.indexOf(n.toLowerCase())).filter((i) => i >= 0) : null
  const ordKey = (r) => (ki && ki.length ? ki.map((i) => norm(r[i])).join("\u0001") : rowKey(r))
  const bag = sameBag(uRows, exp.rows, rowKey)
  const same = bag && (!x.ordered || uRows.every((r, i) => ordKey(r) === ordKey(exp.rows[i])))
  if (!same) {
    if (x.ordered && bag) return { ...out, level: "mid", msg: "Sətirlər düzdür, amma <b>sıra</b> fərqlidir. ORDER BY-ı yoxla (ASC/DESC?)." }
    if (sameBag(uRows, exp.rows, looseKey)) return { ...out, level: "mid", msg: "Rəqəmlər demək olar ki, eynidir, fərq yalnız <b>yuvarlaqlaşdırmadadır</b>. Gözlənilən nəticəyə bax: <code>ROUND(…, 2)</code> lazımdır?" }
    return { ...out, msg: "Sütun və sətir sayı düzdür, amma dəyərlər fərqlidir. Hesablamaları və şərtləri yoxla." }
  }
  const namesOk = en.every((n, i) => un[map[i]] === n)
  if (!namesOk || extra > 0) return { ok: true, level: "mid", msg: `Data tam düzdür! ${extra > 0 ? `Artıq ${extra} sütun var. ` : ""}${!namesOk ? `Sütun adları fərqlidir, gözlənilən: ${en.map((n) => `<code>${esc(n)}</code>`).join(", ")} (AS ilə ad ver).` : ""}` }
  return { ok: true, level: "ok", msg: "Nəticə gözlənilən ilə tam eynidir." }
}

export function renderExercises(main, L, pick) {
  const P = progress()
  const xs = L.exercises || []
  main.innerHTML = ""
  main.style.setProperty("--lc", `var(--${L.id})`)
  main.append(h(`<header class="page-h wrap"><a class="small" href="#/${L.id}">← Dərs ${L.no}: ${esc(L.title)}</a><h1>Tapşırıqlar · Dərs ${L.no}</h1><p>Sorğunu yaz, <kbd>Ctrl</kbd>+<kbd>Enter</kbd> ilə işlət, sonra <b>Yoxla</b>. Yoxlayıcı sənin nəticəni müəllimin tapşırığının həlli ilə müqayisə edir. Sorğu tranzaksiya içində işləyir və bazanı dəyişmir.</p></header>`))
  const lay = h(`<div class="wrap ex-layout"><nav class="ex-list" aria-label="Tapşırıqlar"></nav><section class="ex-main" aria-live="polite"></section></div>`)
  main.append(lay)
  const list = $(".ex-list", lay)
  let sec = null, html = ""
  xs.forEach((x, i) => {
    if (x.sec !== sec) { sec = x.sec; html += `<h4>${esc(sec)}</h4>` }
    html += `<button type="button" data-i="${i}"><span class="xid">${esc(x.id)}</span><span>${esc(x.task.length > 62 ? x.task.slice(0, 60) + "…" : x.task)}</span><span class="xs">${P.ex[x.key]?.ok ? "✓" : ""}</span></button>`
  })
  list.innerHTML = html
  const box = $(".ex-main", lay)
  let cur = Math.max(0, xs.findIndex((x) => x.id === pick))
  if (!pick) { const f = xs.findIndex((x) => !P.ex[x.key]?.ok); cur = f < 0 ? 0 : f }
  const show = (i) => {
    cur = i
    $$("button", list).forEach((b) => b.setAttribute("aria-current", +b.dataset.i === i ? "true" : "false"))
    exercise(box, xs[i], L, () => {
      $$("button", list)[i].querySelector(".xs").textContent = progress().ex[xs[i].key]?.ok ? "✓" : ""
    }, i < xs.length - 1 ? () => show(i + 1) : null)
    history.replaceState(null, "", `#/${L.id}/tapsiriq/${xs[i].id}`)
  }
  list.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { show(+b.dataset.i); box.scrollIntoView({ block: "start", behavior: "smooth" }) } })
  show(cur)
}

export function exercise(box, x, L, onSolved, onNext) {
  const P = progress()
  const saved = P.ex[x.key]
  const isDml = x.kind === "dml", isOpen = x.kind === "open"
  box.innerHTML = ""
  const card = h(`<div class="cell" style="margin-top:0">
    <div class="c-head"><span class="c-title">Tapşırıq ${esc(x.id)} · ${esc(x.sec)}</span>${isDml ? '<span class="tag mut">dəyişiklik</span>' : ""}${saved?.ok ? '<span class="tag plus">həll olunub</span>' : ""}</div>
    <div style="padding:14px 16px 4px"><p class="ex-task">${md(x.task)}</p>
      ${x.cols ? `<p class="ex-cols">Gözlənilən sütunlar: ${x.cols.map((c) => `<code>${esc(c)}</code>`).join(" ")}${x.colsNote ? ` <span class="muted">(${esc(x.colsNote)})</span>` : ""}</p>` : ""}
      ${isDml ? `<p class="small muted">Bu tapşırıq datanı dəyişir. Yoxlama zamanı sənin sorğun işlədilir, sonra bu yoxlama sorğusu ilə nəticə müqayisə olunur və hər şey geri qaytarılır (ROLLBACK):</p><pre class="code-ro" style="padding:0 0 8px">${highlight(x.check)}</pre>` : ""}
    </div></div>`)
  const ed = editor(saved?.sql || (isDml ? "-- Sorğunu bura yaz\n" : "-- Sorğunu bura yaz\nSELECT "), { label: "Tapşırıq " + x.id, onRun: () => run() })
  card.append(ed.el)
  const bar = h(`<div class="c-head" style="border-top:1.5px solid var(--line);border-bottom:0">
    <div class="c-act" style="flex:1"><button type="button" class="btn sm run" data-a="run">▶ İşlət</button>${isOpen ? '<button type="button" class="btn sm primary" data-a="done">✓ Bitirdim</button>' : '<button type="button" class="btn sm primary" data-a="check">✓ Yoxla</button>'}<button type="button" class="btn sm ghost" data-a="hint">💡 İpucu <span data-hn></span></button><button type="button" class="btn sm ghost" data-a="sol">Həlli göstər</button></div>
    ${onNext ? '<button type="button" class="btn sm ghost" data-a="next">Növbəti →</button>' : ""}</div>`)
  card.append(bar)
  const hintsEl = h(`<div class="c-note" hidden></div>`)
  const out = h(`<div class="c-out" hidden></div>`)
  const verdict = h(`<div class="verdict-box" hidden role="status"></div>`)
  const solEl = h(`<div class="c-note" hidden></div>`)
  card.append(hintsEl, verdict, out, solEl)
  box.append(card)
  if (x.note && saved?.ok) box.append(h(`<aside class="box info"><span class="bt">Qeyd</span><p>${md(x.note)}</p></aside>`))
  let hint = 0
  const hints = x.hints || []
  $("[data-hn]", bar).textContent = hints.length ? `(${hints.length})` : ""
  const tries = () => (P.ex[x.key] = P.ex[x.key] || { ok: false, tries: 0 })

  async function run() {
    out.hidden = false
    ed.clearMark()
    try {
      const { all } = await runIsolated(ed.value)
      out.innerHTML = renderResults(all) + `<div class="c-status">Sınaq rejimi: dəyişikliklər geri qaytarıldı</div>`
    } catch (e) {
      out.innerHTML = renderError(e, ed.value)
      if (e.position) ed.markError(+e.position)
    }
    tries().sql = ed.value
    saveProgress()
  }
  async function check() {
    const T = tries()
    T.tries++
    T.sql = ed.value
    T.t = Date.now()
    verdict.hidden = false
    let r
    try {
      const exp = (await runIsolated(x.sol, isDml ? x.check : null)).res
      let user
      try { user = (await runIsolated(ed.value, isDml ? x.check : null)).res }
      catch (e) {
        verdict.className = "verdict-box no"
        verdict.innerHTML = `<h4>Sorğu xəta verdi</h4>`
        out.hidden = false
        out.innerHTML = renderError(e, ed.value)
        if (e.position) ed.markError(+e.position)
        saveProgress()
        return
      }
      r = compare(user, exp, x)
      out.hidden = false
      out.innerHTML = `<div class="two" style="gap:0"><div><div class="c-status">Sənin nəticən · ${user.rows.length} sətir</div>${grid(user, { max: 60 })}</div><div style="border-left:1.5px solid var(--line)"><div class="c-status">Gözlənilən · ${exp.rows.length} sətir</div>${grid(exp, { max: 60 })}</div></div>`
    } catch (e) {
      verdict.className = "verdict-box no"
      verdict.innerHTML = `<h4>Yoxlamaq alınmadı</h4>${renderError(e)}`
      return
    }
    if (r.ok) {
      const first = !T.ok
      T.ok = true
      verdict.className = `verdict-box ${r.level === "ok" ? "ok" : "mid"}`
      verdict.innerHTML = `<h4>${r.level === "ok" ? "✓ Əla! Düzdür." : "✓ Demək olar ki, düzdür"}</h4><p>${r.msg}</p>${x.alt?.length ? `<p class="small" style="margin-top:6px">Bu tapşırığın ${x.alt.length + 1} fərqli düzgün yazılışı var. "Həlli göstər" ilə müqayisə et.</p>` : ""}${x.note ? `<p class="small" style="margin-top:6px">${md(x.note)}</p>` : ""}`
      if (first) toast(`Tapşırıq ${x.id} həll olundu ✓`)
      onSolved && onSolved()
    } else {
      verdict.className = `verdict-box ${r.level === "mid" ? "mid" : "no"}`
      verdict.innerHTML = `<h4>${r.level === "mid" ? "Az qaldı" : "Hələ yox"}</h4><p>${r.msg}</p>${x.note ? `<p class="small" style="margin-top:6px">${md(x.note)}</p>` : ""}${hint < hints.length ? '<p class="small" style="margin-top:6px">İpucu lazımdır? 💡 düyməsini bas.</p>' : ""}`
    }
    saveProgress()
  }
  bar.addEventListener("click", (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a
    if (a === "run") run()
    if (a === "check") check()
    if (a === "next") onNext()
    if (a === "done") {
      const T = tries()
      T.sql = ed.value
      T.t = Date.now()
      const first = !T.ok
      T.ok = true
      saveProgress()
      verdict.hidden = false
      verdict.className = "verdict-box ok"
      verdict.innerHTML = `<h4>✓ Qeyd olundu</h4><p>Bu açıq tapşırıqdır: avtomatik yoxlama yoxdur. Öz həllini "Həlli göstər" ilə müqayisə et.</p>${x.note ? `<p class="small" style="margin-top:6px">${md(x.note)}</p>` : ""}`
      if (first) toast(`Tapşırıq ${x.id} bitdi ✓`)
      onSolved && onSolved()
    }
    if (a === "hint") {
      if (!hints.length) return toast("Bu tapşırıq üçün ipucu yoxdur")
      hint = Math.min(hint + 1, hints.length)
      hintsEl.hidden = false
      hintsEl.innerHTML = hints.slice(0, hint).map((t, i) => `<p style="margin:4px 0">💡 <b>${i + 1}.</b> ${md(t)}</p>`).join("")
      $("[data-hn]", bar).textContent = `(${hint}/${hints.length})`
    }
    if (a === "sol") {
      if (solEl.hidden && !tries().tries && !confirm("Əvvəlcə özün yoxlamaq istəmirsən? Həlli indi görsən, öyrənmə zəifləyir.\n\nYenə də göstərilsin?")) return
      solEl.hidden = !solEl.hidden
      const sols = [x.sol, ...(x.alt || [])]
      solEl.innerHTML = sols.map((s, i) => `<p class="small" style="margin:6px 0 2px"><b>${i ? `Alternativ ${i}` : "Həll"}</b> <button type="button" class="btn sm ghost" data-use="${i}">redaktora köçür</button></p><pre class="code-ro" style="padding:6px 0;border-bottom:1px dashed var(--line)">${highlight(s)}</pre>`).join("") + (x.why ? `<p class="small">${md(x.why)}</p>` : "")
    }
  })
  solEl.addEventListener("click", (e) => {
    const u = e.target.closest("[data-use]")
    if (u) { ed.value = [x.sol, ...(x.alt || [])][+u.dataset.use]; ed.focus() }
  })
  ed.ta.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "Enter") { e.preventDefault(); check() }
  })
  if (isOpen) verdict.hidden = true
  if (isOpen) card.querySelector(".ex-task").insertAdjacentHTML("afterend", '<p class="small muted" style="margin:0 0 8px">Açıq tapşırıq: bir neçə düzgün cavab var. Sorğunu yaz, işlət, nəticəni düşün və "Bitirdim" bas.</p>')
}

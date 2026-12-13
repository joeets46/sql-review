// Sorğu rentgeni: SELECT-i məntiqi icra sırası ilə addım-addım göstərir
// FROM/JOIN → WHERE → GROUP BY → HAVING → SELECT → DISTINCT → ORDER BY → LIMIT
// CTE-li sorğularda hər CTE ayrıca addımdır.
import { $, $$, esc, md, h, sleep, reduced } from "./core.js?v=5e097506"
import { splitClauses, splitList, selItem, highlight, tokenize, stripComments } from "./sqlhl.js?v=5e097506"
import * as DB from "./db.js?v=5e097506"
import { grid, renderError } from "./cell.js?v=5e097506"

const AGG = /\b(COUNT|SUM|AVG|MIN|MAX|STRING_AGG|ARRAY_AGG|JSON_AGG|JSONB_AGG|BOOL_AND|BOOL_OR|EVERY)\s*\(/i
const stripWin = (s) => {
  // OVER (...) olan funksiyaları sil ki, aqreqat kimi sayılmasın
  let out = s
  for (let k = 0; k < 5; k++) out = out.replace(/\b\w+\s*\((?:[^()]|\([^()]*\))*\)\s*OVER\s*(\((?:[^()]|\([^()]*\))*\)|\w+)/gi, "W")
  return out
}

function buildSteps(p) {
  const P = p.parts
  const F = P.from
  const W = P.where ? ` WHERE ${P.where}` : ""
  const G = P.group ? ` GROUP BY ${P.group}` : ""
  const Hv = P.having ? ` HAVING ${P.having}` : ""
  const sel = P.select
  const O = P.order ? ` ORDER BY ${P.order}` : ""
  const items = splitList(sel).map(selItem)
  const grpExprs = P.group
    ? splitList(P.group).map((g) => {
        if (/^\d+$/.test(g)) return items[+g - 1]?.expr || g
        const it = items.find((x) => x.alias && x.alias.toLowerCase() === g.toLowerCase() && x.expr.toLowerCase() !== g.toLowerCase())
        return it ? it.expr : g
      })
    : []
  const hasAgg = AGG.test(stripWin(sel))
  const hasWin = /\bOVER\s*[(\w]/i.test(sel)
  const isJoin = /\bJOIN\b|,/i.test(F)
  const steps = []
  steps.push({
    key: "from", ranges: ["from"], label: isJoin ? "FROM + JOIN" : "FROM", cls: "c-from",
    sql: `SELECT * FROM ${F}`,
    say: (r) => (isJoin ? `<b>FROM + JOIN</b>: cədvəllər birləşdirilir, sonra <b>${r.rows.length}</b> sətirlik ara cədvəl yaranır. Hər sətirdə hər iki cədvəlin sütunları var.` : `<b>FROM</b>: əvvəl cədvəl seçilir: <b>${esc(F)}</b> cədvəlindən bütün <b>${r.rows.length}</b> sətir götürülür. SELECT hələ işləməyib, ona görə bütün sütunlar görünür.`),
  })
  if (P.where)
    steps.push({
      key: "where", ranges: ["where"], label: "WHERE", cls: "c-where",
      sql: `SELECT (${P.where}) AS "WHERE nəticəsi", * FROM ${F}`,
      rowClass: (i, r) => (r[0] === true ? "x-keep" : "x-drop"),
      colClass: (j) => (j === 0 ? "x-col" : ""),
      say: (r) => {
        const t = r.rows.filter((x) => x[0] === true).length
        const f = r.rows.filter((x) => x[0] === false).length
        const u = r.rows.length - t - f
        return `<b>WHERE</b>: şərt hər sətir üçün ayrıca yoxlanır. <b>${t}</b> sətir TRUE olduğu üçün qalır, <b>${f}</b> sətir FALSE${u ? `, <b>${u}</b> sətir NULL (naməlum)` : ""} olduğu üçün düşür. Yalnız TRUE keçir.`
      },
    })
  if (P.group) {
    const keyCols = grpExprs.map((e, i) => `${e} AS "${grpExprs.length > 1 ? "açar " + (i + 1) : "qrup açarı"}"`)
    steps.push({
      key: "group", ranges: ["group"], label: "GROUP BY", cls: "c-grp",
      sql: `SELECT ${keyCols.join(", ")}, * FROM ${F}${W} ORDER BY ${grpExprs.join(", ")}`,
      prep: (r) => {
        let g = -1, prev = null
        r.gi = r.rows.map((row) => {
          const k = JSON.stringify(row.slice(0, grpExprs.length))
          if (k !== prev) { g++; prev = k; return [g, true] }
          return [g, false]
        })
        r.groups = g + 1
      },
      rowClass: (i, row, r) => `g${r.gi[i][0] % 6}${r.gi[i][1] && i ? " gstart" : ""}`,
      colClass: (j) => (j < grpExprs.length ? "x-col" : ""),
      say: (r) => `<b>GROUP BY</b>: ${r.rows.length} sətir <b>${esc(grpExprs.join(", "))}</b> dəyərinə görə <b>${r.groups}</b> qrupa bölünür (hər rəng bir qrupdur). Növbəti addımda hər qrup <b>bir sətrə</b> yığılacaq.`,
    })
  }
  if (P.having)
    steps.push({
      key: "having", ranges: ["having"], label: "HAVING", cls: "c-hav",
      sql: `SELECT ${grpExprs.map((e) => e).join(", ")}${grpExprs.length ? ", " : ""}COUNT(*) AS "sətir sayı", (${P.having}) AS "HAVING nəticəsi" FROM ${F}${W} GROUP BY ${grpExprs.join(", ") || "()"}`,
      rowClass: (i, r) => (r[r.length - 1] === true ? "x-keep" : "x-drop"),
      colClass: (j, f) => (f?.name === "HAVING nəticəsi" ? "x-col" : ""),
      say: (r) => `<b>HAVING</b>: indi şərt tək sətirlərə yox, <b>qruplara</b> tətbiq olunur. ${r.rows.length} qrupdan <b>${r.rows.filter((x) => x[x.length - 1] === true).length}</b>-i qalır. Aqreqat (COUNT, AVG…) şərti buna görə WHERE-də yox, HAVING-də yazılır.`,
    })
  steps.push({
    key: "select", ranges: ["select"], label: hasAgg && !P.group ? "SELECT + aqreqat" : "SELECT", cls: "c-sel",
    sql: `SELECT ${sel} FROM ${F}${W}${G}${Hv}`,
    say: (r) =>
      P.group
        ? `<b>SELECT</b>: hər qrupdan <b>bir sətir</b> qalır və aqreqatlar hesablanır, nəticədə <b>${r.rows.length}</b> sətir.${hasWin ? " Pəncərə funksiyaları (OVER) da bu mərhələdə, qruplaşmadan <b>sonra</b> hesablanır." : ""}`
        : hasAgg
          ? `<b>SELECT</b>: GROUP BY yoxdur, amma aqreqat var. Bütün sətirlər <b>bir qrup</b> sayılır və bir sətrə yığılır.`
          : `<b>SELECT</b>: yalnız istənilən sütunlar və ifadələr hesablanır${items.some((x) => x.alias) ? ", ləqəblər (AS) burada yaranır" : ""}.${hasWin ? " Pəncərə funksiyaları (OVER) sətirləri yığmadan hesablanır." : ""} Sətir sayı: <b>${r.rows.length}</b>.`,
  })
  if (p.distinct)
    steps.push({
      key: "distinct", ranges: ["select"], label: "DISTINCT", cls: "c-sel",
      sql: `SELECT DISTINCT ${sel} FROM ${F}${W}${G}${Hv}`,
      say: (r, prev) => `<b>DISTINCT</b>: eyni sətirlər birə endirilir: ${prev ? prev.rows.length : "?"} → <b>${r.rows.length}</b> sətir.`,
    })
  const D = p.distinct ? "DISTINCT " : ""
  if (P.order)
    steps.push({
      key: "order", ranges: ["order"], label: "ORDER BY", cls: "c-ord",
      sql: `SELECT ${D}${sel} FROM ${F}${W}${G}${Hv}${O}`,
      say: () => `<b>ORDER BY</b>: hazır nəticə <b>${esc(P.order)}</b> üzrə sıralanır. ORDER BY SELECT-dən <b>sonra</b> işlədiyi üçün burada ləqəbləri (AS) istifadə etmək olur.`,
    })
  if (P.limit || P.offset || P.fetch) {
    const lim = parseInt(P.limit || (P.fetch || "").match(/\d+/)?.[0] || "NaN")
    const off = parseInt(P.offset || "0") || 0
    steps.push({
      key: "limit", ranges: ["limit", "offset", "fetch"], label: P.offset ? "LIMIT / OFFSET" : "LIMIT", cls: "c-lim",
      sql: `SELECT ${D}${sel} FROM ${F}${W}${G}${Hv}${O}`,
      rowClass: (i) => (i < off || (!isNaN(lim) && i >= off + lim) ? "x-cut" : "x-keep"),
      say: (r) => `<b>LIMIT${P.offset ? " / OFFSET" : ""}</b>: ən sonda kəsilir. ${off ? `İlk <b>${off}</b> sətir ötürülür, ` : ""}${isNaN(lim) ? "" : `<b>${lim}</b> sətir saxlanılır`}, qalanlar atılır. Nəticədə ${Math.max(0, Math.min(isNaN(lim) ? r.rows.length : lim, r.rows.length - off))} sətir qalır.`,
    })
  }
  return steps
}

// CTE-ləri ayır: WITH [RECURSIVE] a AS (...), b AS (...) <əsas sorğu>
function cteSteps(src) {
  const toks = tokenize(src)
  let k = 0
  const nextW = () => { while (k < toks.length && (toks[k].t === "ws" || toks[k].t === "c")) k++; return toks[k] }
  nextW(); k++ // WITH
  let rec = false
  if (nextW()?.v.toUpperCase() === "RECURSIVE") { rec = true; k++ }
  const ctes = []
  while (k < toks.length) {
    const nameT = nextW(); if (!nameT || nameT.t !== "w") return null
    const startI = nameT.i
    k++
    // istəyə bağlı sütun siyahısı
    if (nextW()?.t === "(") { let d = 0; do { if (toks[k].t === "(") d++; if (toks[k].t === ")") d--; k++ } while (d > 0 && k < toks.length) }
    if (nextW()?.v.toUpperCase() !== "AS") return null
    k++
    if (/^(NOT|MATERIALIZED)$/i.test(nextW()?.v)) { k++; if (/^MATERIALIZED$/i.test(nextW()?.v)) k++ }
    if (nextW()?.t !== "(") return null
    let d = 0
    do { if (toks[k].t === "(") d++; if (toks[k].t === ")") d--; k++ } while (d > 0 && k < toks.length)
    const endI = toks[k - 1].i + 1
    ctes.push({ name: nameT.v, def: src.slice(startI, endI) })
    if (nextW()?.t === ",") { k++; continue }
    break
  }
  const mainI = nextW()?.i ?? src.length
  const main = src.slice(mainI)
  const W = "WITH " + (rec ? "RECURSIVE " : "")
  const steps = ctes.map((c, i) => ({
    key: "cte" + i, label: "CTE " + c.name, cls: "c-join", cte: i,
    sql: `${W}${ctes.slice(0, i + 1).map((x) => x.def).join(",\n")}\nSELECT * FROM ${c.name}`,
    say: (r) => `<b>CTE ${esc(c.name)}</b>: müvəqqəti, adlı nəticə cədvəli: <b>${r.rows.length}</b> sətir.${i ? " Əvvəlki CTE-lərə adı ilə istinad edə bilir." : ""}${rec && /UNION/i.test(c.def) ? " Rekursiv CTE: başlanğıc sətirdən başlayır və şərt ödənənə qədər özünü təkrar çağırır." : ""}`,
  }))
  steps.push({ key: "main", label: "Əsas sorğu", cls: "c-sel", cte: -1, sql: src, say: (r) => `<b>Əsas sorğu</b>: CTE-ləri adi cədvəl kimi istifadə edir və yekun nəticəni verir: <b>${r.rows.length}</b> sətir.` })
  return { steps, ctes, main, mainI, W }
}

function sqlView(p, step, cte) {
  if (cte) {
    return cte.ctes.map((c, i) => `<span class="${step.cte === i ? "act" : ""}">${highlight(c.def)}</span>`).join(",\n") + "\n" + `<span class="${step.cte === -1 ? "act" : ""}">${highlight(cte.main)}</span>`
  }
  const segs = Object.entries(p.ranges).sort((a, b) => a[1][0] - b[1][0])
  return segs.map(([k, [a, b]]) => `<span class="${step.ranges.includes(k) ? "act" : ""}">${highlight(p.src.slice(a, b))}</span>`).join("")
}

export async function xray(cellEl, sql) {
  $(".xraybox", cellEl)?.remove()
  const src = stripComments(sql).trim().replace(/;\s*$/, "")
  const p = splitClauses(src)
  let steps, cte = null
  if (p.ok) steps = buildSteps(p)
  else if (p.why === "cte") {
    cte = cteSteps(p.src)
    steps = cte?.steps
  }
  const box = h(`<div class="xray xraybox" role="region" aria-label="Sorğu rentgeni"></div>`)
  cellEl.append(box)
  if (!steps) {
    box.innerHTML = `<div class="xr-body"><p class="xr-say">Bu sorğu üçün rentgen yoxdur (məs. UNION və ya mürəkkəb quruluş). Rentgen tək SELECT və CTE-li sorğularda işləyir.</p></div>`
    return
  }
  box.innerHTML = `<div class="xr-steps" role="tablist" aria-label="İcra addımları">${steps.map((s, i) => `<button type="button" class="xr-step ${s.cls}" role="tab" data-i="${i}"><span aria-hidden="true">${i + 1}.</span> ${esc(s.label)}</button>`).join("")}</div>
  <div class="xr-body"><div class="xr-ctl"><button type="button" class="btn sm" data-x="prev">← Əvvəlki</button><button type="button" class="btn sm primary" data-x="next">Növbəti →</button><button type="button" class="btn sm ghost" data-x="play">▶ Avtomatik</button><span class="small muted">İcra sırası yazılış sırası ilə eyni deyil.</span><button type="button" class="btn sm ghost" data-x="close" style="margin-left:auto">Bağla ✕</button></div>
  <pre class="xr-sql"></pre><p class="xr-say" aria-live="polite"></p><div class="xr-tbl"></div></div>`
  let cur = 0, playing = false, prevRes = null
  const cache = {}
  async function show(i) {
    cur = Math.max(0, Math.min(steps.length - 1, i))
    const s = steps[cur]
    $$(".xr-step", box).forEach((b, k) => {
      b.toggleAttribute("aria-current", k === cur)
      if (k === cur) b.setAttribute("aria-current", "step")
      b.classList.toggle("done", k < cur)
    })
    const color = getComputedStyle($(".xr-step." + s.cls, box)).color
    box.style.setProperty("--xc", color)
    $(".xr-sql", box).innerHTML = sqlView(p, s, cte)
    try {
      const r = cache[cur] || (cache[cur] = await DB.qa(s.sql))
      const res = { fields: r.fields.map((f) => ({ name: f.name, type: f.dataTypeID })), rows: r.rows }
      s.prep && !res.gi && s.prep(res)
      const prev = cur > 0 && cache[cur - 1] ? { rows: cache[cur - 1].rows } : prevRes
      $(".xr-say", box).innerHTML = s.say(res, prev)
      $(".xr-tbl", box).innerHTML = `<div class="fade-in">${grid(res, { max: 120, rowClass: s.rowClass ? (k, row) => s.rowClass(k, row, res) : null, colClass: s.colClass })}</div>`
      prevRes = res
    } catch (e) {
      $(".xr-say", box).innerHTML = "Bu addımı göstərmək alınmadı:"
      $(".xr-tbl", box).innerHTML = renderError(e, s.sql)
    }
    $('[data-x="prev"]', box).disabled = cur === 0
    $('[data-x="next"]', box).disabled = cur === steps.length - 1
  }
  box.addEventListener("click", async (e) => {
    const st = e.target.closest(".xr-step")
    if (st) return show(+st.dataset.i)
    const a = e.target.closest("[data-x]")?.dataset.x
    if (a === "prev") show(cur - 1)
    if (a === "next") show(cur + 1)
    if (a === "close") { playing = false; box.remove() }
    if (a === "play") {
      playing = !playing
      e.target.textContent = playing ? "❚❚ Dayandır" : "▶ Avtomatik"
      if (playing && cur === steps.length - 1) await show(0)
      while (playing && cur < steps.length - 1) {
        await sleep(reduced() ? 3200 : 2400)
        if (!playing || !box.isConnected) break
        await show(cur + 1)
      }
      playing = false
      if (box.isConnected) $('[data-x="play"]', box).textContent = "▶ Avtomatik"
    }
  })
  box.addEventListener("keydown", (e) => {
    if (e.target.closest(".xr-steps") && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault()
      show(cur + (e.key === "ArrowRight" ? 1 : -1)).then(() => $$(".xr-step", box)[cur].focus())
    }
  })
  await show(0)
  box.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" })
}

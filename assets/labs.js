// Laboratoriyalar (Dərs 2 və 3). Hamısı brauzerdəki əsl PostgreSQL-də canlı sorğu işlədir.
// Mətnlər qısa interfeys yazılarıdır; dərs izahları şifrəli məzmundadır.
import { $, $$, esc, md, h, sleep, reduced } from "./core.js?v=af922c09"
import * as DB from "./db.js?v=af922c09"
import { highlight } from "./sqlhl.js?v=af922c09"
import { grid, renderError, fmt } from "./cell.js?v=af922c09"

export const LABS = {}

// ── köməkçilər ──
const G = (r) => ({ fields: r.fields.map((f) => ({ name: f.name, type: f.dataTypeID })), rows: r.rows })
const PAL = ["--k-grp", "--k-join", "--k-where", "--k-sel", "--k-hav", "--k-ord", "--k-from", "--k-lim"]
const col = (i) => `var(${PAL[i % PAL.length]})`
const pill = (v) => {
  const t = v === null || v === undefined ? "NULL" : v === "true" || v === true ? "TRUE" : v === "false" || v === false ? "FALSE" : String(v)
  const c = t === "NULL" ? "c-grp" : t === "TRUE" ? "c-sel" : t === "FALSE" ? "c-where" : ""
  return `<span class="pill ${c}">${esc(t)}</span>`
}
// FLIP animasiyası: elementləri yeni yerinə "uçurur"
function flip(nodes, mutate, ms = 650) {
  const first = new Map(nodes.map((n) => [n, n.getBoundingClientRect()]))
  mutate()
  if (reduced()) return
  for (const n of nodes) {
    const a = first.get(n), b = n.getBoundingClientRect()
    const dx = a.left - b.left, dy = a.top - b.top
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
    n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: ms, easing: "cubic-bezier(.2,.8,.2,1)" })
  }
}
const chips = (items, cur, attr = "data-m") => `<div class="row" role="group">${items.map(([k, l]) => `<button type="button" class="chip" ${attr}="${esc(k)}" aria-pressed="${k === cur}">${l}</button>`).join("")}</div>`
const press = (el, attr, k) => $$(`[${attr}]`, el).forEach((b) => b.setAttribute("aria-pressed", b.getAttribute(attr) === k))

// ═════════════════════ DƏRS 2 ═════════════════════

// ── JOIN laboratoriyası ──
LABS.joinlab = async (el, b) => {
  const ids = b.ids || [1, 2, 3, 4, 7, 8]
  const P = await DB.q(`SELECT player_id, username FROM players WHERE player_id = ANY($1::int[]) ORDER BY player_id`, [ids])
  const Gs = await DB.q(`SELECT guild_id, guild_name, leader_id FROM guilds ORDER BY guild_id`)
  const pairs = []
  P.forEach((p) => Gs.forEach((g) => g.leader_id === p.player_id && pairs.push([p.player_id, g.guild_id])))
  const M = [["inner", "INNER JOIN"], ["left", "LEFT JOIN"], ["right", "RIGHT JOIN"], ["full", "FULL OUTER JOIN"], ["anti", "LEFT JOIN + IS NULL"]]
  el.innerHTML = `${chips(M, "inner")}
    <div class="jl" style="margin-top:14px">
      <div class="side"><h4 class="c-from">players p <span class="muted">· ${P.length} sətir</span></h4>${P.map((p) => `<div class="jrow" data-l="${p.player_id}"><span>${p.player_id}</span><span>${esc(p.username)}</span></div>`).join("")}</div>
      <div></div>
      <div class="side"><h4 class="c-join">guilds g <span class="muted">· ${Gs.length} sətir</span></h4>${Gs.map((g) => `<div class="jrow" data-r="${g.guild_id}"><span>${esc(g.guild_name)}</span><span>leader_id <b>${g.leader_id}</b></span></div>`).join("")}</div>
      <svg class="links" aria-hidden="true"></svg>
    </div>
    <p class="tiny muted" style="margin:2px 0 0">Şərt: <code>g.leader_id = p.player_id</code>. Xətlər uyğun gələn cütlərdir.</p>
    <pre class="code-ro" data-sql style="padding:12px 0 6px"></pre>
    <p class="small" data-say aria-live="polite" style="margin:0 0 8px"></p>
    <div class="vout jout"></div>`
  const jl = $(".jl", el), svg = $("svg.links", el)
  let mode = "inner"
  const lines = () => {
    const box = jl.getBoundingClientRect()
    svg.innerHTML = pairs
      .map(([l, r]) => {
        const a = $(`[data-l="${l}"]`, jl).getBoundingClientRect(), z = $(`[data-r="${r}"]`, jl).getBoundingClientRect()
        const x1 = a.right - box.left, y1 = a.top + a.height / 2 - box.top, x2 = z.left - box.left, y2 = z.top + z.height / 2 - box.top
        const mx = (x1 + x2) / 2
        const on = mode !== "anti"
        return `<path d="M${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="var(--k-join)" stroke-width="${on ? 2.5 : 1.5}" ${on ? "" : 'stroke-dasharray="4 5" opacity=".35"'}/><circle cx="${x1}" cy="${y1}" r="3.5" fill="var(--k-join)"/><circle cx="${x2}" cy="${y2}" r="3.5" fill="var(--k-join)"/>`
      })
      .join("")
  }
  new ResizeObserver(lines).observe(jl)
  const sqlFor = (m) => {
    const j = m === "inner" ? "INNER JOIN" : m === "right" ? "RIGHT JOIN" : m === "full" ? "FULL OUTER JOIN" : "LEFT JOIN"
    return `SELECT p.player_id, p.username, g.guild_name, g.leader_id
FROM (SELECT * FROM players
      WHERE player_id IN (${ids.join(", ")})) AS p   -- soldakı ${ids.length} oyunçu
${j} guilds g ON g.leader_id = p.player_id${m === "anti" ? "\nWHERE g.guild_id IS NULL" : ""}
ORDER BY p.player_id, g.guild_id;`
  }
  const draw = async () => {
    press(el, "data-m", mode)
    const lm = new Set(pairs.map((p) => p[0])), rm = new Set(pairs.map((p) => p[1]))
    $$("[data-l]", jl).forEach((r) => {
      const m = lm.has(+r.dataset.l)
      r.classList.toggle("unmatched", !m)
      r.classList.toggle("gone", mode === "anti" ? m : !m && (mode === "inner" || mode === "right"))
    })
    $$("[data-r]", jl).forEach((r) => {
      const m = rm.has(+r.dataset.r)
      r.classList.toggle("unmatched", !m)
      r.classList.toggle("gone", mode === "anti" || (!m && (mode === "inner" || mode === "left")))
    })
    lines()
    const sql = sqlFor(mode)
    $("[data-sql]", el).innerHTML = highlight(sql)
    try {
      const r = G(await DB.qa(sql))
      const both = r.rows.filter((x) => x[0] !== null && x[2] !== null).length
      const lo = r.rows.filter((x) => x[2] === null).length, ro = r.rows.filter((x) => x[0] === null).length
      $("[data-say]", el).innerHTML = `<b>${r.rows.length}</b> sətir: <span class="pill c-join">${both} cüt</span> <span class="pill c-from">${lo} yalnız solda</span> <span class="pill c-hav">${ro} yalnız sağda</span>`
      $(".vout", el).innerHTML = grid(r, { rowClass: (i, x) => (x[0] === null ? "ronly" : x[2] === null ? "lonly" : "both") })
    } catch (e) { $(".vout", el).innerHTML = renderError(e, sql) }
  }
  el.addEventListener("click", (e) => { const c = e.target.closest("[data-m]"); if (c) { mode = c.dataset.m; draw() } })
  draw()
}

// ── Fan-out: sətir partlaması ──
LABS.fanout = async (el, b) => {
  const players = (await DB.q(`SELECT p.player_id, p.username,
      (SELECT COUNT(*) FROM scores s WHERE s.player_id = p.player_id)::int AS s,
      (SELECT COUNT(*) FROM player_achievements pa WHERE pa.player_id = p.player_id)::int AS a
    FROM players p ORDER BY p.player_id`)).filter((p) => p.s > 0 && p.a > 0)
  const start = b.player || players[0].player_id
  const M = [["one", "1 JOIN: + scores"], ["two", "2 JOIN: + scores + achievements"], ["fix", "Düzgün: ayrıca say"]]
  el.innerHTML = `<div class="row"><label for="foP" class="small"><b>Oyunçu:</b></label><select id="foP" class="sel">${players.map((p) => `<option value="${p.player_id}" ${p.player_id === start ? "selected" : ""}>${esc(p.username)} · ${p.s} xal, ${p.a} nailiyyət</option>`).join("")}</select></div>
    <div style="margin-top:10px">${chips(M, "two")}</div>
    <div class="two" style="margin-top:14px;align-items:start"><div data-mx></div><div data-st></div></div>
    <pre class="code-ro" data-sql style="padding:12px 0 0"></pre>`
  let mode = "two"
  const draw = async () => {
    press(el, "data-m", mode)
    const id = +$("#foP", el).value
    const S = await DB.q(`SELECT score_id, score_value FROM scores WHERE player_id = $1 ORDER BY score_id`, [id])
    const A = await DB.q(`SELECT a.achievement_id, a.achievement_name FROM player_achievements pa JOIN achievements a USING (achievement_id) WHERE pa.player_id = $1 ORDER BY 1`, [id])
    const two = mode === "two"
    const n = mode === "one" ? S.length : mode === "two" ? S.length * A.length : null
    $("[data-mx]", el).innerHTML = mode === "fix"
      ? `<div class="row" style="gap:18px;align-items:start"><div><p class="tiny muted" style="margin:0 0 4px">scores (ayrıca)</p>${S.map((s) => `<div class="pill c-from" style="display:block;margin-bottom:4px">#${s.score_id} · ${fmt(s.score_value)}</div>`).join("")}</div><div><p class="tiny muted" style="margin:0 0 4px">achievements (ayrıca)</p>${A.map((a) => `<div class="pill c-grp" style="display:block;margin-bottom:4px">${esc(a.achievement_name)}</div>`).join("")}</div></div><p class="small" style="margin:10px 0 0">Hər "çox" tərəf <b>ayrıca</b> sayılır və heç nə vurulmur: ${S.length} + ${A.length}.</p>`
      : `<table class="mini" aria-label="JOIN-dən sonra yaranan sətirlər"><thead><tr><th>score ↓ \\ achievement →</th>${two ? A.map((a) => `<th title="${esc(a.achievement_name)}">${esc(a.achievement_name.split(" ")[0])}…</th>`).join("") : "<th>sətir</th>"}</tr></thead>
        <tbody>${S.map((s) => `<tr><th>#${s.score_id} · ${fmt(s.score_value)}</th>${two ? A.map(() => `<td class="on" style="text-align:center">●</td>`).join("") : `<td class="on" style="text-align:center">●</td>`}</tr>`).join("")}</tbody></table>
        <p class="small" style="margin:10px 0 0">Hər <b>●</b> nəticədə bir sətirdir: ${two ? `<b>${S.length} × ${A.length} = ${n}</b> sətir. Hər xal hər nailiyyətlə cütləşdi.` : `<b>${n}</b> sətir, problem yoxdur.`}</p>`
    let sql, rows
    if (mode === "fix") {
      sql = `SELECT
  (SELECT COUNT(*) FROM scores WHERE player_id = ${id}) AS scores,
  (SELECT SUM(score_value) FROM scores WHERE player_id = ${id}) AS total_score,
  (SELECT COUNT(*) FROM player_achievements WHERE player_id = ${id}) AS achievements;`
    } else {
      sql = `SELECT COUNT(*)                   AS "COUNT(*)",
       COUNT(DISTINCT s.score_id) AS "COUNT(DISTINCT score_id)",
       SUM(s.score_value)         AS "SUM(score_value)"
FROM players p
JOIN scores s ON s.player_id = p.player_id${two ? "\nJOIN player_achievements pa ON pa.player_id = p.player_id" : ""}
WHERE p.player_id = ${id};`
    }
    $("[data-sql]", el).innerHTML = highlight(sql)
    try {
      rows = G(await DB.qa(sql))
      const real = (await DB.q(`SELECT SUM(score_value) AS t FROM scores WHERE player_id = $1`, [id]))[0].t
      const r = rows.rows[0]
      $("[data-st]", el).innerHTML = grid(rows) + (mode === "two"
        ? `<p class="small" style="margin:10px 0 0"><span class="pill c-where">COUNT(*) = ${r[0]}</span> şişib (əslində ${S.length}). <span class="pill c-sel">COUNT(DISTINCT) = ${r[1]}</span> sayı xilas edir, amma <span class="pill c-where">SUM = ${fmt(r[2])}</span> hələ də <b>${A.length} dəfə</b> böyükdür (əslində ${fmt(real)}).</p>`
        : mode === "one" ? `<p class="small" style="margin:10px 0 0">Bir "çox" tərəf: say və cəm düzgündür.</p>`
        : `<p class="small" style="margin:10px 0 0;color:var(--ok)">✓ Hər rəqəm düzgündür. Bir çox oyunçu üçün eyni üsul: hər tərəfi əvvəlcədən <code>GROUP BY player_id</code> ilə yığ, sonra JOIN et.</p>`)
    } catch (e) { $("[data-st]", el).innerHTML = renderError(e, sql) }
  }
  $("#foP", el).onchange = draw
  el.addEventListener("click", (e) => { const c = e.target.closest("[data-m]"); if (c) { mode = c.dataset.m; draw() } })
  draw()
}

// ── GROUP BY addım-addım ──
LABS.groupby = async (el, b) => {
  const rows = await DB.q(`SELECT player_id, username, subscription_tier AS tier, country_code AS country, total_playtime_minutes AS pt FROM players ORDER BY player_id`)
  const KEYS = [["tier", "subscription_tier"], ["country", "country_code"]]
  const AGG = [["count", "COUNT(*)"], ["sum", "SUM(total_playtime_minutes)"], ["avg", "AVG(total_playtime_minutes)"], ["max", "MAX(total_playtime_minutes)"]]
  const st = { key: b.key || "tier", agg: "count", where: false, having: 0, step: 0 }
  const STEPS = ["FROM", "WHERE", "GROUP BY", "aqreqat", "HAVING", "SELECT"]
  el.innerHTML = `<div class="row" style="gap:16px">
      <label class="small">GROUP BY <select class="sel" data-k>${KEYS.map(([k, c]) => `<option value="${k}">${c}</option>`).join("")}</select></label>
      <label class="small">Aqreqat <select class="sel" data-a>${AGG.map(([k, c]) => `<option value="${k}">${c}</option>`).join("")}</select></label>
      <label class="small"><input type="checkbox" data-w> WHERE total_playtime_minutes &gt; 3000</label>
      <label class="small">HAVING COUNT(*) &gt;= <input type="range" min="0" max="5" value="0" data-h style="width:90px"> <b data-hv>yox</b></label></div>
    <ol class="stepper" style="margin-top:12px" aria-label="Addımlar">${STEPS.map((s, i) => `<li><button type="button" class="chip" data-s="${i}">${i + 1}. ${s}</button></li>`).join("")}</ol>
    <div class="row"><button type="button" class="btn sm" data-prev>◂ Geri</button><button type="button" class="btn sm primary" data-next>Növbəti addım ▸</button><span class="small" data-say aria-live="polite"></span></div>
    <div class="gb-stage" style="margin-top:12px"><div class="gb-pool"></div><div class="gb-buckets"></div></div>
    <pre class="code-ro" data-sql style="padding:12px 0 6px"></pre><div class="vout"></div>`
  const pool = $(".gb-pool", el), bk = $(".gb-buckets", el)
  const sqlText = () => {
    const k = KEYS.find((x) => x[0] === st.key)[1], a = AGG.find((x) => x[0] === st.agg)[1]
    return `SELECT ${k}, COUNT(*) AS players${st.agg !== "count" ? `,\n       ${st.agg === "avg" ? `ROUND(${a}, 0)` : a} AS ${st.agg}_playtime` : ""}
FROM players${st.where ? "\nWHERE total_playtime_minutes > 3000" : ""}
GROUP BY ${k}${st.having ? `\nHAVING COUNT(*) >= ${st.having}` : ""}
ORDER BY players DESC, ${k};`
  }
  const aggOf = (list) => {
    const v = list.map((r) => r.pt)
    return st.agg === "count" ? v.length : st.agg === "sum" ? v.reduce((s, x) => s + x, 0) : st.agg === "avg" ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : Math.max(...v)
  }
  const build = () => {
    // chips: hamısı hovuzda
    const keys = [...new Set(rows.map((r) => r[st.key]))].sort()
    const cidx = Object.fromEntries(keys.map((k, i) => [k, i]))
    pool.innerHTML = rows.map((r) => `<span class="gb-chip" data-id="${r.player_id}" style="--gc:${col(cidx[r[st.key]])}" title="${esc(r.username)}">${esc(r.username)} <small>${esc(r[st.key])} · ${r.pt}</small></span>`).join("")
    bk.innerHTML = ""
    $("[data-sql]", el).innerHTML = highlight(sqlText())
    $(".vout", el).innerHTML = ""
  }
  const passW = (r) => !st.where || r.pt > 3000
  const go = async (to) => {
    to = Math.max(0, Math.min(STEPS.length - 1, to))
    if (to < st.step) { build(); st.step = 0 }
    while (st.step < to) {
      st.step++
      const s = st.step
      if (s === 1) $$(".gb-chip", pool).forEach((c) => c.classList.toggle("out", !passW(rows.find((r) => r.player_id === +c.dataset.id))))
      if (s === 2) {
        const kept = rows.filter(passW)
        const keys = [...new Set(kept.map((r) => r[st.key]))].sort((a, b) => kept.filter((r) => r[st.key] === b).length - kept.filter((r) => r[st.key] === a).length || String(a).localeCompare(String(b)))
        const all = [...new Set(rows.map((r) => r[st.key]))].sort()
        bk.innerHTML = keys.map((k) => `<div class="gb-b" data-k="${esc(k)}" style="--gc:${col(all.indexOf(k))}"><h5>${esc(k)}</h5><div class="gb-in"></div><div class="gb-res"></div></div>`).join("")
        const moving = $$(".gb-chip:not(.out)", pool)
        flip(moving, () => moving.forEach((c) => { const r = rows.find((x) => x.player_id === +c.dataset.id); $(`.gb-b[data-k="${CSS.escape(String(r[st.key]))}"] .gb-in`, bk).append(c) }))
        if (!reduced()) await sleep(500)
      }
      if (s === 3) $$(".gb-b", bk).forEach((g) => { const list = rows.filter((r) => passW(r) && String(r[st.key]) === g.dataset.k); $(".gb-res", g).innerHTML = `${AGG.find((x) => x[0] === st.agg)[1].replace("total_playtime_minutes", "pt")} = <b>${fmt(aggOf(list))}</b>${st.agg !== "count" ? ` <span class="muted">· COUNT = ${list.length}</span>` : ""}` })
      if (s === 4) $$(".gb-b", bk).forEach((g) => g.classList.toggle("fail", st.having > 0 && rows.filter((r) => passW(r) && String(r[st.key]) === g.dataset.k).length < st.having))
      if (s === 5) {
        try { $(".vout", el).innerHTML = grid(G(await DB.qa(sqlText()))) } catch (e) { $(".vout", el).innerHTML = renderError(e, sqlText()) }
      }
    }
    const kept = rows.filter(passW).length
    const groups = $$(".gb-b", bk).length, ok = $$(".gb-b:not(.fail)", bk).length
    const say = [`${rows.length} sətir oxundu`, st.where ? `${kept} sətir qaldı (${rows.length - kept} atıldı)` : "WHERE yoxdur, hamısı qalır", `${groups} qrup yarandı`, "hər qrup üçün bir dəyər hesablandı", st.having ? `${ok} qrup qaldı` : "HAVING yoxdur", `nəticə: ${ok} sətir`]
    $("[data-say]", el).innerHTML = `<b>${STEPS[st.step]}:</b> ${say[st.step]}`
    $$("[data-s]", el).forEach((c) => c.setAttribute("aria-pressed", +c.dataset.s === st.step))
    $("[data-next]", el).disabled = st.step === STEPS.length - 1
  }
  const reset = () => { st.step = 0; build(); go(0) }
  $("[data-k]", el).onchange = (e) => { st.key = e.target.value; reset() }
  $("[data-a]", el).onchange = (e) => { st.agg = e.target.value; reset() }
  $("[data-w]", el).onchange = (e) => { st.where = e.target.checked; reset() }
  $("[data-h]", el).oninput = (e) => { st.having = +e.target.value; $("[data-hv]", el).textContent = st.having || "yox"; reset() }
  $("[data-next]", el).onclick = () => go(st.step + 1)
  $("[data-prev]", el).onclick = () => go(st.step - 1)
  el.addEventListener("click", (e) => { const c = e.target.closest("[data-s]"); if (c) go(+c.dataset.s) })
  $("[data-k]", el).value = st.key
  reset()
}

// ── Yazılış sırası ↔ icra sırası ──
LABS.order = async (el, b) => {
  const C = { "SELECT": "c-sel", "FROM": "c-from", "JOIN": "c-join", "WHERE": "c-where", "GROUP BY": "c-grp", "HAVING": "c-hav", "ORDER BY": "c-ord", "LIMIT": "c-lim" }
  const WR = ["SELECT", "FROM", "JOIN", "WHERE", "GROUP BY", "HAVING", "ORDER BY", "LIMIT"]
  const EX = ["FROM", "JOIN", "WHERE", "GROUP BY", "HAVING", "SELECT", "ORDER BY", "LIMIT"]
  const tries = b.tries || [
    ["Ləqəb WHERE-də", "SELECT username, total_playtime_minutes / 60 AS hours\nFROM players\nWHERE hours > 100;"],
    ["Ləqəb ORDER BY-da", "SELECT username, total_playtime_minutes / 60 AS hours\nFROM players\nORDER BY hours DESC\nLIMIT 5;"],
    ["Aqreqat WHERE-də", "SELECT country_code, COUNT(*) AS n\nFROM players\nWHERE COUNT(*) > 1\nGROUP BY country_code;"],
    ["Aqreqat HAVING-də", "SELECT country_code, COUNT(*) AS n\nFROM players\nGROUP BY country_code\nHAVING COUNT(*) > 1\nORDER BY n DESC;"],
  ]
  let ex = false
  el.innerHTML = `<div class="row"><button type="button" class="btn sm primary" data-t>İcra sırasına düz ▸</button><span class="small" data-say></span></div>
    <ol class="order-strip" style="list-style:none;padding:0;margin:14px 0">${WR.map((c, i) => `<li class="oc ${C[c]}" data-c="${c}"><i>${i + 1}</i>${c}</li>`).join("")}</ol>
    <p class="small" style="margin:0 0 8px"><b>Yoxla:</b> ləqəb və aqreqat harada işləyir?</p>
    <div class="row">${tries.map(([t], i) => `<button type="button" class="chip" data-q="${i}">${esc(t)}</button>`).join("")}</div>
    <pre class="code-ro" data-sql style="padding:10px 0 4px"></pre><div class="vout"></div>`
  const strip = $(".order-strip", el)
  const paint = () => {
    const ord = ex ? EX : WR
    const lis = $$(".oc", strip)
    flip(lis, () => ord.forEach((c, i) => { const li = $(`[data-c="${c}"]`, strip); $("i", li).textContent = i + 1; strip.append(li) }), 800)
    $("[data-t]", el).textContent = ex ? "◂ Yazılış sırasına qaytar" : "İcra sırasına düz ▸"
    $("[data-say]", el).innerHTML = ex ? "<b>İcra sırası:</b> PostgreSQL sorğunu belə emal edir." : "<b>Yazılış sırası:</b> sorğunu belə yazırıq."
  }
  $("[data-t]", el).onclick = () => { ex = !ex; paint() }
  el.addEventListener("click", async (e) => {
    const c = e.target.closest("[data-q]")
    if (!c) return
    $$("[data-q]", el).forEach((x) => x.setAttribute("aria-pressed", x === c))
    const sql = tries[+c.dataset.q][1]
    $("[data-sql]", el).innerHTML = highlight(sql)
    try { const r = G(await DB.qa(sql)); $(".vout", el).innerHTML = `<p class="small" style="color:var(--ok);margin:0 0 6px">✓ İşlədi: ${r.rows.length} sətir</p>` + grid(r, { max: 6 }) }
    catch (x) { $(".vout", el).innerHTML = renderError(x, sql) }
  })
  paint()
}

// ── NOT IN və NULL ──
LABS.notin = async (el) => {
  let noNull = false, pick = null
  el.innerHTML = `<div class="row"><span class="small"><b>Alt sorğu:</b> <code>SELECT game_id FROM transactions</code></span><label class="small"><input type="checkbox" data-nn> <code>WHERE game_id IS NOT NULL</code> əlavə et</label></div>
    <p class="small" style="margin:8px 0 4px">Alt sorğunun qaytardığı təkrarsız dəyərlər:</p><div class="row" data-list></div>
    <div class="two" style="margin-top:14px;align-items:start"><div data-tbl></div><div data-why aria-live="polite"></div></div>`
  const draw = async () => {
    const f = noNull ? " WHERE game_id IS NOT NULL" : ""
    const vals = (await DB.q(`SELECT DISTINCT game_id FROM transactions${f} ORDER BY game_id NULLS LAST`)).map((r) => r.game_id)
    $("[data-list]", el).innerHTML = vals.map((v) => (v === null ? pill(null) : `<span class="pill c-from">${v}</span>`)).join(" ")
    const sql = `SELECT g.game_id, g.game_name,
  (g.game_id NOT IN (SELECT game_id FROM transactions${f}))::text AS "NOT IN",
  (NOT EXISTS (SELECT 1 FROM transactions t WHERE t.game_id = g.game_id))::text AS "NOT EXISTS"
FROM games g ORDER BY g.game_id`
    const R = await DB.q(sql)
    const nIn = R.filter((r) => r["NOT IN"] === "true").length, nEx = R.filter((r) => r["NOT EXISTS"] === "true").length
    $("[data-tbl]", el).innerHTML = `<table class="mini" style="width:100%"><thead><tr><th>game_id</th><th>game_name</th><th>NOT IN</th><th>NOT EXISTS</th></tr></thead><tbody>${R.map((r) => `<tr data-g="${r.game_id}" tabindex="0" style="cursor:pointer" class="${pick === r.game_id ? "hot" : ""}"><td>${r.game_id}</td><td>${esc(r.game_name)}</td><td>${pill(r["NOT IN"])}</td><td>${pill(r["NOT EXISTS"])}</td></tr>`).join("")}</tbody>
      <tfoot><tr><th colspan="2">WHERE-dən keçən (yalnız TRUE)</th><th><b>${nIn}</b></th><th><b>${nEx}</b></th></tr></tfoot></table><p class="tiny muted">Sətrə klik et: NOT IN-in içini aç.</p>`
    if (pick !== null) explainRow(pick, vals)
    else $("[data-why]", el).innerHTML = `<p class="small" style="margin:0">${noNull ? "NULL çıxarıldı: NOT IN və NOT EXISTS indi eyni cavabı verir." : `Siyahıda ${pill(null)} var. Bir sətrə klik et və niyə NOT IN sütununda heç vaxt ${pill("true")} olmadığını gör.`}</p>`
  }
  const explainRow = async (id, vals) => {
    const vs = vals.map((v) => `(${v === null ? "NULL::int" : v})`).join(", ")
    const parts = await DB.q(`SELECT v, (${+id} <> v)::text AS r FROM (VALUES ${vs}) t(v)`)
    const all = (await DB.q(`SELECT (${+id} NOT IN (${vals.map((v) => (v === null ? "NULL" : v)).join(", ")}))::text AS r`))[0].r
    $("[data-why]", el).innerHTML = `<p class="small" style="margin:0 0 6px"><code>${id} NOT IN (${vals.map((v) => (v === null ? "NULL" : v)).join(", ")})</code> əslində budur:</p>
      <div class="row" style="gap:4px;align-items:center">${parts.map((p, i) => `${i ? '<b class="small">AND</b>' : ""}<span class="small mono">${id} &lt;&gt; ${p.v === null ? "NULL" : p.v}</span> ${pill(p.r)}`).join(" ")}</div>
      <p class="small" style="margin:10px 0 0">Nəticə: ${pill(all)}. ${all === "true" ? "WHERE bu sətri saxlayır." : all === "false" ? "Oyun siyahıda var, sətir düşür (düzgün)." : `Bir <b>NULL</b> hər şeyi NULL edir: \`TRUE AND NULL = NULL\`. WHERE yalnız TRUE saxlayır, sətir <b>səssizcə</b> düşür.`.replace(/`([^`]+)`/g, "<code>$1</code>")}</p>`
  }
  $("[data-nn]", el).onchange = (e) => { noNull = e.target.checked; draw() }
  const onPick = (e) => { const r = e.target.closest("[data-g]"); if (r) { pick = +r.dataset.g; draw() } }
  el.addEventListener("click", onPick)
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") onPick(e) })
  draw()
}

// ── Korrelyasiyalı alt sorğu: sətir-sətir ──
LABS.correlated = async (el) => {
  const P = await DB.q(`SELECT player_id, username, country_code, total_playtime_minutes AS pt FROM players ORDER BY country_code, player_id`)
  let i = -1, timer = null
  const res = {}
  el.innerHTML = `<div class="row"><button type="button" class="btn sm" data-prev>◂</button><button type="button" class="btn sm primary" data-next>Növbəti sətir ▸</button><button type="button" class="btn sm" data-auto>▶ Avtomatik</button><button type="button" class="btn sm ghost" data-all>Hamısı</button><span class="small" data-cnt aria-live="polite"></span></div>
    <div class="two" style="margin-top:12px;align-items:start"><div class="grid-wrap" style="max-height:420px" data-tbl></div><div data-in></div></div>`
  const tbl = () => {
    $("[data-tbl]", el).innerHTML = `<table class="mini" style="width:100%"><thead><tr><th>username</th><th>country</th><th>playtime</th><th>ölkə ortası</th><th></th></tr></thead><tbody>${P.map((p, k) => {
      const r = res[k]
      return `<tr class="${k === i ? "hot" : r ? (r.ok ? "keep" : "drop") : ""}" data-k="${k}"><td>${esc(p.username)}</td><td>${p.country_code}</td><td>${p.pt}</td><td>${r ? fmt(r.avg) : ""}</td><td>${r ? (r.ok ? "✓" : "✗") : ""}</td></tr>`
    }).join("")}</tbody></table>`
    $(`[data-k="${i}"]`, el)?.scrollIntoView({ block: "nearest" })
    const done = Object.keys(res).length, ok = Object.values(res).filter((r) => r.ok).length
    $("[data-cnt]", el).innerHTML = `Daxili sorğu <b>${done}</b> / ${P.length} dəfə işlədi · nəticədə <b>${ok}</b> oyunçu`
  }
  const step = async (k) => {
    if (k < 0 || k >= P.length) return
    i = k
    const p = P[k]
    const sql = `SELECT AVG(p2.total_playtime_minutes)
FROM players p2
WHERE p2.country_code = '${p.country_code}';  -- p.country_code`
    if (!res[k]) {
      const r = (await DB.q(`SELECT ROUND(AVG(total_playtime_minutes), 2) AS avg, COUNT(*)::int AS n FROM players WHERE country_code = $1`, [p.country_code]))[0]
      res[k] = { avg: r.avg, n: r.n, ok: p.pt > +r.avg }
    }
    const r = res[k]
    $("[data-in]", el).innerHTML = `<p class="small" style="margin:0 0 4px">Xarici sətir: <b>${esc(p.username)}</b> (${p.country_code}, ${p.pt} dəq)</p>
      <pre class="code-ro" style="padding:4px 0">${highlight(sql)}</pre>
      <p class="small" style="margin:6px 0">Daxili sorğu ${r.n} oyunçunun ortasını qaytardı: <b>${fmt(r.avg)}</b></p>
      <p class="small" style="margin:0"><code>${p.pt} &gt; ${fmt(r.avg)}</code> → ${pill(r.ok ? "true" : "false")} ${r.ok ? "nəticəyə düşür" : "düşmür"}${r.n === 1 ? " <span class=\"muted\">(ölkədə tək oyunçudur, öz ortasına bərabərdir)</span>" : ""}</p>`
    tbl()
  }
  const stop = () => { clearInterval(timer); timer = null; $("[data-auto]", el).textContent = "▶ Avtomatik" }
  $("[data-next]", el).onclick = () => { stop(); step(i + 1) }
  $("[data-prev]", el).onclick = () => { stop(); step(i - 1) }
  $("[data-auto]", el).onclick = () => {
    if (timer) return stop()
    $("[data-auto]", el).textContent = "❚❚ Dayan"
    timer = setInterval(() => (i >= P.length - 1 ? stop() : step(i + 1)), reduced() ? 300 : 900)
  }
  $("[data-all]", el).onclick = async () => { stop(); for (let k = 0; k < P.length; k++) await step(k) }
  el.addEventListener("click", (e) => { const r = e.target.closest("[data-k]"); if (r) { stop(); step(+r.dataset.k) } })
  tbl()
  $("[data-in]", el).innerHTML = `<p class="small" style="margin:0">"Növbəti sətir" bas: Postgres hər oyunçu üçün daxili sorğunu <b>yenidən</b> işlədir, bu dəfə həmin oyunçunun ölkəsi ilə.</p>`
}

// ═════════════════════ DƏRS 3 ═════════════════════

// ── Pəncərə laboratoriyası ──
LABS.window = async (el, b) => {
  const F = {
    rn: ["ROW_NUMBER()", "ROW_NUMBER()", "t.created_at", "", "part"],
    rank: ["RANK()", "RANK()", "t.amount DESC", "", "part"],
    dense: ["DENSE_RANK()", "DENSE_RANK()", "t.amount DESC", "", "part"],
    run: ["SUM: yığılan", "SUM(t.amount)", "t.created_at", "", "cum"],
    tot: ["SUM: ORDER BY-sız", "SUM(t.amount)", null, "", "part"],
    avg3: ["AVG: 3 sətirlik", "AVG(t.amount)", "t.created_at", "\n          ROWS BETWEEN 2 PRECEDING AND CURRENT ROW", "rows2"],
    lag: ["LAG()", "LAG(t.amount)", "t.created_at", "", "prev"],
    lead: ["LEAD()", "LEAD(t.amount)", "t.created_at", "", "next"],
    ntile: ["NTILE(2)", "NTILE(2)", "t.amount", "", "part"],
    first: ["FIRST_VALUE()", "FIRST_VALUE(t.amount)", "t.created_at", "", "first"],
  }
  const ids = b.ids || [1, 2, 4, 8]
  const st = { fn: b.fn && F[b.fn] ? b.fn : "rank", part: b.part ?? b.fn !== "rank", cur: 0 }
  el.innerHTML = `<div class="row"><label class="small">Funksiya <select class="sel" data-f>${Object.entries(F).map(([k, f]) => `<option value="${k}">${f[0]}</option>`).join("")}</select></label>
      <label class="small"><input type="checkbox" data-p> PARTITION BY username</label>
      <button type="button" class="btn sm ghost" data-g>GROUP BY olsaydı?</button></div>
    <pre class="code-ro" data-sql style="padding:10px 0 6px"></pre>
    <div class="two" style="align-items:start"><div class="grid-wrap wl" data-t></div><div><p class="small" data-say aria-live="polite" style="margin:0"></p><div data-gb style="margin-top:10px"></div></div></div>`
  $("[data-f]", el).value = st.fn
  $("[data-p]", el).checked = st.part
  const sqlFor = () => {
    const [, e, ord, frame] = F[st.fn]
    const over = [st.part ? "PARTITION BY p.username" : "", ord ? `ORDER BY ${ord}` : ""].filter(Boolean).join(" ")
    const win = `${e} OVER (${over}${frame})`
    return `SELECT p.username, t.created_at::date AS day, t.amount,
       ${st.fn === "avg3" ? `ROUND(${win}, 2)` : win} AS result
FROM transactions t
JOIN players p ON p.player_id = t.player_id
WHERE t.player_id IN (${ids.join(", ")}) AND t.status = 'completed'
ORDER BY ${st.part ? "p.username, " : ""}${ord || "t.created_at"}, t.transaction_id;`
  }
  let rows = [], groups = []
  const frameOf = (i) => {
    const g = groups[i], G = rows.map((r, k) => k).filter((k) => groups[k] === g), gi = G.indexOf(i)
    const kind = F[st.fn][4]
    if (kind === "part") return G
    if (kind === "cum") return G.slice(0, gi + 1)
    if (kind === "rows2") return G.slice(Math.max(0, gi - 2), gi + 1)
    if (kind === "prev") return gi > 0 ? [G[gi - 1]] : []
    if (kind === "next") return gi < G.length - 1 ? [G[gi + 1]] : []
    if (kind === "first") return [G[0]]
    return []
  }
  const paint = () => {
    const fr = new Set(frameOf(st.cur))
    const allG = [...new Set(groups)]
    $("[data-t]", el).innerHTML = `<table class="mini" style="width:100%"><thead><tr><th>username</th><th>day</th><th>amount</th><th style="color:var(--k-grp)">result</th></tr></thead><tbody>${rows.map((r, i) => `<tr data-i="${i}" tabindex="0" class="${i === st.cur ? "cur" : ""} ${fr.has(i) ? "inw" : ""} ${groups[i] !== groups[st.cur] ? "outp" : ""} ${i > 0 && groups[i] !== groups[i - 1] ? "pstart" : ""}" style="--gc:${col(allG.indexOf(groups[i]))}"><td>${esc(r[0])}</td><td>${r[1]}</td><td>${fmt(r[2])}</td><td><b>${fmt(r[3])}</b></td></tr>`).join("")}</tbody></table>`
    const r = rows[st.cur]
    const kind = F[st.fn][4]
    const what = { part: "bütün hissə (partition)", cum: "hissənin əvvəlindən cari sətrə qədər", rows2: "cari + əvvəlki 2 sətir", prev: "bir əvvəlki sətir", next: "bir sonrakı sətir", first: "hissənin ilk sətri" }[kind]
    $("[data-say]", el).innerHTML = `Cari sətir: <b>${esc(r[0])}</b>, ${fmt(r[2])}<br>Pəncərə: <b>${what}</b> → <b>${fr.size}</b> sətir işıqlanıb<br>Nəticə: <span class="pill c-grp">${fmt(r[3])}</span>${fr.size === 0 ? ` <span class="muted">(qonşu yoxdur → NULL)</span>` : ""}<br><span class="tiny muted">Başqa sətrə klik et (və ya ↑ ↓).</span>`
  }
  const load = async () => {
    const sql = sqlFor()
    $("[data-sql]", el).innerHTML = highlight(sql)
    let r
    try { r = await DB.qa(sql) } catch (e) { $("[data-t]", el).innerHTML = renderError(e, sql); return }
    rows = r.rows
    groups = rows.map((x) => (st.part ? x[0] : "*"))
    st.cur = Math.min(st.cur, rows.length - 1)
    paint()
  }
  $("[data-f]", el).onchange = (e) => { st.fn = e.target.value; load() }
  $("[data-p]", el).onchange = (e) => { st.part = e.target.checked; load() }
  $("[data-g]", el).onclick = async () => {
    const sql = `SELECT p.username, SUM(t.amount) AS total\nFROM transactions t\nJOIN players p ON p.player_id = t.player_id\nWHERE t.player_id IN (${ids.join(", ")}) AND t.status = 'completed'\nGROUP BY p.username;`
    $("[data-gb]", el).innerHTML = `<p class="small" style="margin:0 0 4px"><b>GROUP BY</b> eyni datanı <b>yığır</b>: ${rows.length} sətir → 4 sətir, tək alışlar itir.</p><pre class="code-ro" style="padding:0 0 6px">${highlight(sql)}</pre>` + grid(G(await DB.qa(sql)))
  }
  const pick = (e) => { const tr = e.target.closest("[data-i]"); if (tr) { st.cur = +tr.dataset.i; paint(); $(`[data-i="${st.cur}"]`, el)?.focus() } }
  $("[data-t]", el).addEventListener("click", pick)
  $("[data-t]", el).addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); st.cur = Math.max(0, Math.min(rows.length - 1, st.cur + (e.key === "ArrowDown" ? 1 : -1))); paint(); $(`[data-i="${st.cur}"]`, el)?.focus() }
    if (e.key === "Enter") pick(e)
  })
  load()
}

// ── Axın diaqramı (CTE boru xətti) ──
LABS.flow = async (el, b) => {
  const cols = b.cols || [], edges = b.edges || []
  const nodes = Object.fromEntries(cols.flatMap((c) => c.n.map((n) => [n.id, n])))
  el.innerHTML = `<div class="flow">${cols.map((c) => `<div class="fcol"><p class="tiny muted fct">${esc(c.t)}</p>${c.n.map((n) => `<button type="button" class="fnode" data-n="${esc(n.id)}"><b>${esc(n.l)}</b>${n.d ? `<span class="tiny">${esc(n.d)}</span>` : ""}<span class="fcount tiny" data-c="${esc(n.id)}">…</span></button>`).join("")}</div>`).join("")}<svg class="links" aria-hidden="true"></svg></div><div class="vout" style="margin-top:12px"></div>`
  const box = $(".flow", el), svg = $("svg", box)
  const draw = () => {
    const R = box.getBoundingClientRect()
    svg.innerHTML = `<defs><marker id="fa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--k-join)"/></marker></defs>` + edges.map(([a, z]) => {
      const A = $(`[data-n="${a}"]`, box)?.getBoundingClientRect(), Z = $(`[data-n="${z}"]`, box)?.getBoundingClientRect()
      if (!A || !Z) return ""
      const x1 = A.right - R.left, y1 = A.top + A.height / 2 - R.top, x2 = Z.left - R.left - 3, y2 = Z.top + Z.height / 2 - R.top, mx = (x1 + x2) / 2
      return `<path data-e="${a}-${z}" d="M${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="var(--k-join)" stroke-width="2" marker-end="url(#fa)" opacity=".55"/>`
    }).join("")
  }
  new ResizeObserver(draw).observe(box)
  for (const n of Object.values(nodes)) {
    if (!n.sql) continue
    DB.q(`SELECT COUNT(*)::int AS n FROM (${n.sql}) x`).then((r) => ($(`[data-c="${n.id}"]`, box).textContent = `${r[0].n} sətir`)).catch(() => ($(`[data-c="${n.id}"]`, box).textContent = ""))
  }
  box.addEventListener("click", async (e) => {
    const bt = e.target.closest("[data-n]")
    if (!bt) return
    const n = nodes[bt.dataset.n]
    $$(".fnode", box).forEach((x) => x.classList.toggle("on", x === bt))
    $$("path[data-e]", svg).forEach((p) => p.setAttribute("opacity", p.dataset.e.split("-").includes(n.id) ? "1" : ".25"))
    try {
      const r = G(await DB.qa(n.sql + "\nLIMIT 8"))
      $(".vout", el).innerHTML = `<p class="small" style="margin:0 0 4px"><b>${esc(n.l)}</b> · ilk 8 sətir</p><pre class="code-ro" style="padding:0 0 6px">${highlight(n.sql.replace(/ (FROM|LEFT JOIN|JOIN|WHERE|GROUP BY|ORDER BY|SELECT pe\.|\), )/g, "\n$1"))}</pre>` + grid(r)
    } catch (x) { $(".vout", el).innerHTML = renderError(x, n.sql) }
  })
}

// ── Rekursiya addım-addım ──
LABS.recursive = async (el, b) => {
  const EX = b.examples || [
    { t: "Tarix seriyası", sql: `WITH RECURSIVE series AS (
    SELECT DATE '2024-01-01' AS dt, 0 AS step           -- başlanğıc
    UNION ALL
    SELECT dt + 1, step + 1                              -- rekursiv hissə
    FROM series
    WHERE dt < DATE '2024-01-07'
)
SELECT step, dt FROM series;` },
    { t: "Dost şəbəkəsi (dostun dostu)", sql: `WITH RECURSIVE network AS (
    SELECT 1 AS player_id, 0 AS step, ARRAY[1] AS path  -- başlanğıc: DragonSlayer99
    UNION ALL
    SELECT f.friend_id, n.step + 1, n.path || f.friend_id
    FROM network n
    JOIN friendships f ON f.player_id = n.player_id AND f.status = 'accepted'
    WHERE NOT f.friend_id = ANY(n.path)                -- dövrə girmə
      AND n.step < 4
)
SELECT n.step, p.username, n.path
FROM network n JOIN players p ON p.player_id = n.player_id
ORDER BY n.step, p.username;` },
  ]
  let ex = 0, k = 0, R = null
  el.innerHTML = `<div class="row">${EX.map((x, i) => `<button type="button" class="chip" data-x="${i}" aria-pressed="${i === 0}">${esc(x.t)}</button>`).join("")}</div>
    <pre class="code-ro" data-sql style="padding:10px 0 6px"></pre>
    <div class="row"><button type="button" class="btn sm" data-r>↺ Başlanğıc</button><button type="button" class="btn sm primary" data-n>Növbəti addım ▸</button><button type="button" class="btn sm ghost" data-a>Sona qədər</button><span class="small" data-say aria-live="polite"></span></div>
    <div class="two" style="margin-top:12px;align-items:start"><div><p class="tiny muted" style="margin:0 0 4px">Bu addımda yeni yaranan sətirlər (işçi cədvəl)</p><div data-w></div></div><div><p class="tiny muted" style="margin:0 0 4px">UNION ALL ilə yığılan nəticə</p><div data-acc></div></div></div>`
  const maxStep = () => Math.max(...R.rows.map((r) => r[0]))
  const paint = () => {
    const last = maxStep()
    const now = R.rows.filter((r) => r[0] === k), acc = R.rows.filter((r) => r[0] <= k)
    const f = R.fields
    $("[data-w]", el).innerHTML = now.length ? grid({ fields: f, rows: now }) : `<div class="empty-res">0 sətir → rekursiya dayanır</div>`
    $("[data-acc]", el).innerHTML = grid({ fields: f, rows: acc }, { rowClass: (i, r) => (r[0] === k ? "x-keep" : "") })
    $("[data-say]", el).innerHTML = k > last ? `<b>Addım ${k}:</b> rekursiv hissə yeni sətir qaytarmadı. <b>Son.</b> Cəmi ${R.rows.length} sətir.` : k === 0 ? "<b>Addım 0:</b> başlanğıc (base case) bir dəfə işlədi." : `<b>Addım ${k}:</b> rekursiv hissə addım ${k - 1}-in sətirlərinə tətbiq olundu → <b>${now.length}</b> yeni sətir.`
    $("[data-n]", el).disabled = k > last
  }
  const load = async () => {
    $$("[data-x]", el).forEach((c) => c.setAttribute("aria-pressed", +c.dataset.x === ex))
    $("[data-sql]", el).innerHTML = highlight(EX[ex].sql)
    R = G(await DB.qa(EX[ex].sql))
    k = 0
    paint()
  }
  el.addEventListener("click", (e) => { const c = e.target.closest("[data-x]"); if (c) { ex = +c.dataset.x; load() } })
  $("[data-r]", el).onclick = () => { k = 0; paint() }
  $("[data-n]", el).onclick = () => { k++; paint() }
  $("[data-a]", el).onclick = async () => { while (k <= maxStep()) { k++; paint(); await sleep(reduced() ? 0 : 350) } }
  load()
}

// ── Normallaşma: UNF → 3NF ──
LABS.nf = async (el, b) => {
  const steps = b.steps || [{ t: "UNF" }, { t: "1NF" }, { t: "2NF" }, { t: "3NF" }]
  const ids = b.ids || [1, 2, 6, 11]
  const CN = `(VALUES ('US', 'United States'), ('GB', 'United Kingdom'), ('CA', 'Canada'), ('DE', 'Germany'), ('JP', 'Japan'), ('KR', 'South Korea')) AS c(code, name)`
  const src = await DB.q(`SELECT DISTINCT p.username, p.country_code, c.name AS country_name, g.game_name, g.developer
    FROM game_sessions gs JOIN players p ON p.player_id = gs.player_id JOIN games g ON g.game_id = gs.game_id
    JOIN ${CN} ON c.code = p.country_code WHERE p.player_id = ANY($1::int[]) ORDER BY 1, 4`, [ids])
  let s = 0
  el.innerHTML = `<ol class="stepper">${steps.map((x, i) => `<li><button type="button" class="chip" data-s="${i}">${esc(x.t)}</button></li>`).join("")}</ol>
    <p class="small" data-d style="margin:0 0 10px"></p><div class="nf-tables" data-t></div><p class="small" data-stat style="margin:10px 0 0"></p>
    <div class="row" style="margin-top:8px"><button type="button" class="btn sm" data-prev>◂ Geri</button><button type="button" class="btn sm primary" data-next>Növbəti forma ▸</button><button type="button" class="btn sm ghost" data-anom hidden>Anomaliya: developer-i bir sətirdə dəyiş</button></div>`
  const uniq = (arr) => [...new Map(arr.map((r) => [JSON.stringify(r), r])).values()]
  const T = (cap, head, rows, o = {}) => {
    const seen = {}
    return `<table class="mini nf-t"><caption>${esc(cap)} <span class="muted">· ${rows.length} sətir</span></caption><thead><tr>${head.map((h, j) => `<th class="${(o.pk || []).includes(j) ? "pkc" : ""}">${esc(h)}${(o.pk || []).includes(j) ? " 🔑" : ""}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, j) => {
      let bad = false
      if (o.dep && o.dep[j] !== undefined) { const key = j + "|" + r[o.dep[j]]; bad = seen[key] !== undefined; seen[key] = 1 }
      if (o.multi && o.multi.includes(j)) bad = true
      return `<td class="${bad ? "badv" : ""} ${(o.pk || []).includes(j) ? "pkc" : ""}">${esc(v)}</td>`
    }).join("")}</tr>`).join("")}</tbody></table>`
  }
  let anomaly = false
  const paint = () => {
    $$("[data-s]", el).forEach((c) => c.setAttribute("aria-pressed", +c.dataset.s === s))
    $("[data-d]", el).innerHTML = `<b>${esc(steps[s].t)}.</b> ${md(steps[s].d || "")}`
    const players = uniq(src.map((r) => [r.username, r.country_code, r.country_name]))
    let html = "", cells = 0, bad = 0
    const add = (cap, head, rows, o) => { html += T(cap, head, rows, o); cells += rows.length * head.length }
    const S = src.map((r, i) => ({ ...r, developer: anomaly && i === 0 ? "Combat Studios Ltd." : r.developer }))
    if (s === 0) {
      const un = players.map(([u, , cn]) => [u, cn, S.filter((r) => r.username === u).map((r) => r.game_name).join(", "), S.filter((r) => r.username === u).map((r) => r.developer).join(", ")])
      add("player_game_data", ["username", "country", "games_played", "developers"], un, { multi: [2, 3] })
    }
    if (s === 1) add("player_games (1NF)", ["username", "country_name", "game_name", "developer"], S.map((r) => [r.username, r.country_name, r.game_name, r.developer]), { pk: [0, 2], dep: { 1: 0, 3: 2 } })
    if (s === 2) {
      add("players", ["username", "country_code", "country_name"], players, { pk: [0], dep: { 2: 1 } })
      add("player_games", ["username", "game_name"], S.map((r) => [r.username, r.game_name]), { pk: [0, 1] })
      add("games", ["game_name", "developer"], uniq(S.map((r) => [r.game_name, r.developer])), { pk: [0] })
    }
    if (s === 3) {
      add("players", ["username", "country_code"], players.map((p) => [p[0], p[1]]), { pk: [0] })
      add("countries", ["country_code", "country_name"], uniq(players.map((p) => [p[1], p[2]])), { pk: [0] })
      add("player_games", ["username", "game_name"], S.map((r) => [r.username, r.game_name]), { pk: [0, 1] })
      add("games", ["game_name", "developer"], uniq(src.map((r) => [r.game_name, r.developer])), { pk: [0] })
    }
    $("[data-t]", el).innerHTML = html
    bad = $$(".badv", el).length
    $("[data-stat]", el).innerHTML = `Saxlanılan xana: <b>${cells}</b> · təkrarlanan / atomik olmayan: <b class="${bad ? "" : ""}" style="color:${bad ? "var(--bad)" : "var(--ok)"}">${bad}</b>${anomaly && s === 1 ? ` · <b style="color:var(--bad)">Battle Royale Arena-nın indi iki fərqli developer-i var! Hansı doğrudur?</b>` : ""}`
    $("[data-anom]", el).hidden = s !== 1
    $("[data-prev]", el).disabled = s === 0
    $("[data-next]", el).disabled = s === steps.length - 1
  }
  el.addEventListener("click", (e) => { const c = e.target.closest("[data-s]"); if (c) { s = +c.dataset.s; paint() } })
  $("[data-prev]", el).onclick = () => { s--; paint() }
  $("[data-next]", el).onclick = () => { s++; anomaly = false; paint() }
  $("[data-anom]", el).onclick = () => { anomaly = !anomaly; paint() }
  paint()
}

// ── İndeks laboratoriyası (100 000 sətir) ──
LABS.index = async (el, b) => {
  const N = b.n || 100000
  const Q = {
    eq: "SELECT * FROM lab_events WHERE player_id = 42",
    fn: "SELECT * FROM lab_events WHERE created_at::date = '2024-01-15'",
    rng: "SELECT * FROM lab_events WHERE created_at >= '2024-01-15' AND created_at < '2024-01-16'",
  }
  const res = []
  el.innerHTML = `<p class="small" style="margin:0 0 8px">Sintetik cədvəl: <code>lab_events(id, player_id, created_at, value)</code>, ${N.toLocaleString("az")} sətir. Addımları sıra ilə bas.</p>
    <div class="row">
      <button type="button" class="btn sm" data-a="mk">1. Cədvəli yarat</button>
      <button type="button" class="btn sm" data-a="q1">2. Axtar (indekssiz)</button>
      <button type="button" class="btn sm" data-a="ix">3. İndeks yarat</button>
      <button type="button" class="btn sm" data-a="q2">4. Yenidən axtar</button>
      <button type="button" class="btn sm" data-a="tr">5. Funksiya tələsi</button>
      <button type="button" class="btn sm ghost" data-a="rm">Sil</button></div>
    <pre class="code-ro" data-sql style="padding:10px 0 4px"></pre><p class="small" data-say aria-live="polite" style="margin:0 0 8px"></p><div data-tbl></div>`
  const say = (h) => ($("[data-say]", el).innerHTML = h)
  const show = (sql) => ($("[data-sql]", el).innerHTML = highlight(sql))
  const nodes = (p, out = []) => { out.push(p); (p.Plans || []).forEach((c) => nodes(c, out)); return out }
  const exists = async () => (await DB.q(`SELECT to_regclass('lab_events') IS NOT NULL AS e`))[0].e
  const measure = async (label, sql) => {
    show(`EXPLAIN ANALYZE\n${sql};`)
    const j = await DB.explain(sql, true)
    const ns = nodes(j.Plan)
    const scan = ns.find((n) => /Scan/.test(n["Node Type"])) || j.Plan
    const removed = ns.reduce((s, n) => s + (n["Rows Removed by Filter"] || 0), 0)
    res.push({ label, node: scan["Node Type"] + (scan["Index Name"] ? ` (${scan["Index Name"]})` : ""), rows: j.Plan["Actual Rows"], removed, ms: j["Execution Time"] })
    const max = Math.max(...res.map((r) => r.ms))
    $("[data-tbl]", el).innerHTML = `<table class="mini" style="width:100%"><thead><tr><th>sorğu</th><th>plan düyünü</th><th>tapılan</th><th>boşuna oxunan</th><th>vaxt</th></tr></thead><tbody>${res.map((r) => `<tr><td>${esc(r.label)}</td><td><span class="pill ${/Seq/.test(r.node) ? "c-where" : "c-sel"}">${esc(r.node)}</span></td><td style="text-align:right">${r.rows}</td><td style="text-align:right">${r.removed.toLocaleString("az")}</td><td style="min-width:150px"><span class="ibar" style="width:${Math.max(3, (r.ms / max) * 100)}%;background:${/Seq/.test(r.node) ? "var(--k-where)" : "var(--k-sel)"}"></span> ${r.ms.toFixed(2)} ms</td></tr>`).join("")}</tbody></table>`
    return { scan, removed, ms: j["Execution Time"], rows: j.Plan["Actual Rows"] }
  }
  const act = {
    mk: async () => {
      const sql = `DROP TABLE IF EXISTS lab_events;
CREATE TABLE lab_events AS
SELECT g AS id,
       (g % 5000) + 1 AS player_id,
       TIMESTAMP '2024-01-01' + g * INTERVAL '37 seconds' AS created_at,
       (random() * 100)::int AS value
FROM generate_series(1, ${N}) AS g;
ANALYZE lab_events;`
      show(sql); say("Yaradılır…")
      const t = performance.now()
      await DB.rawExec(sql)
      res.length = 0; $("[data-tbl]", el).innerHTML = ""
      say(`✓ ${N.toLocaleString("az")} sətir ${Math.round(performance.now() - t)} ms-də yarandı (brauzerin içində!). İndi 2-ci addım.`)
    },
    q1: async () => {
      if (!(await exists())) return say("Əvvəl 1-ci addım: cədvəli yarat.")
      await DB.rawExec("DROP INDEX IF EXISTS lab_events_player")
      const r = await measure("player_id = 42 (indekssiz)", Q.eq)
      say(`<b>${r.scan["Node Type"]}</b>: 20 sətri tapmaq üçün ${r.removed.toLocaleString("az")} sətir oxunub atıldı.`)
    },
    ix: async () => {
      if (!(await exists())) return say("Əvvəl 1-ci addım: cədvəli yarat.")
      const sql = "CREATE INDEX lab_events_player ON lab_events (player_id);"
      show(sql)
      const t = performance.now()
      await DB.rawExec("DROP INDEX IF EXISTS lab_events_player;" + sql)
      say(`✓ İndeks ${Math.round(performance.now() - t)} ms-də quruldu. Bu, yazma qiymətidir: hər yeni sətir indeksi də yeniləyəcək.`)
    },
    q2: async () => {
      if (!(await exists())) return say("Əvvəl 1-ci addım: cədvəli yarat.")
      const r = await measure("player_id = 42 (indeksli)", Q.eq)
      say(/Seq/.test(r.scan["Node Type"]) ? "İndeks hələ yoxdur: 3-cü addım." : `<b>${r.scan["Node Type"]}</b>: indeks birbaşa lazımi sətirlərə apardı, boşuna oxunan sətir: ${r.removed}.`)
    },
    tr: async () => {
      if (!(await exists())) return say("Əvvəl 1-ci addım: cədvəli yarat.")
      await DB.rawExec("CREATE INDEX IF NOT EXISTS lab_events_created ON lab_events (created_at)")
      const a = await measure("created_at::date = … (funksiya)", Q.fn)
      const z = await measure("created_at >= … AND < … (aralıq)", Q.rng)
      show(`CREATE INDEX lab_events_created ON lab_events (created_at);\n\n-- PİS: sütuna funksiya\n${Q.fn};\n\n-- YAXŞI: aralıq\n${Q.rng};`)
      say(`Eyni ${Math.round(z.rows)} sətir. Funksiya ilə: <b>${a.scan["Node Type"]}</b> (${a.ms.toFixed(1)} ms). Aralıqla: <b>${z.scan["Node Type"]}</b> (${z.ms.toFixed(1)} ms). İndeks <code>created_at</code>-i saxlayır, <code>created_at::date</code>-i yox.`)
    },
    rm: async () => { await DB.rawExec("DROP TABLE IF EXISTS lab_events"); res.length = 0; $("[data-tbl]", el).innerHTML = ""; show(""); say("Cədvəl silindi.") },
  }
  el.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a
    if (!a) return
    $$("[data-a]", el).forEach((x) => (x.disabled = true))
    try { await act[a]() } catch (x) { $("[data-tbl]", el).innerHTML = renderError(x) } finally { $$("[data-a]", el).forEach((x) => (x.disabled = false)) }
  })
}

// ── UPSERT qum qutusu ──
LABS.upsert = async (el) => {
  await DB.rawExec(`CREATE TEMP TABLE IF NOT EXISTS lab_daily (
    player_id INT, stat_date DATE, sessions INT NOT NULL, minutes INT NOT NULL,
    PRIMARY KEY (player_id, stat_date))`)
  el.innerHTML = `<p class="small" style="margin:0 0 8px">Müvəqqəti <code>lab_daily</code> cədvəli (açar: player_id + stat_date). Eyni gün üçün bir neçə dəfə yüklə və fərqə bax.</p>
    <div class="row">
      <label class="small">player_id <select class="sel" data-p><option>1</option><option>2</option><option>3</option></select></label>
      <label class="small">stat_date <select class="sel" data-d><option>2024-01-20</option><option>2024-01-21</option><option>2024-01-22</option></select></label>
      <label class="small">sessions <input type="number" min="0" max="99" value="1" data-s style="width:64px" class="sel"></label>
      <label class="small">minutes <input type="number" min="0" max="999" value="60" data-m style="width:76px" class="sel"></label></div>
    <div class="row" style="margin-top:8px">
      <button type="button" class="btn sm" data-a="ins">INSERT</button>
      <button type="button" class="btn sm primary" data-a="upd">ON CONFLICT DO UPDATE</button>
      <button type="button" class="btn sm" data-a="non">ON CONFLICT DO NOTHING</button>
      <button type="button" class="btn sm ghost" data-a="clr">Təmizlə</button></div>
    <pre class="code-ro" data-sql style="padding:10px 0 4px"></pre><div data-msg aria-live="polite"></div><div data-tbl style="margin-top:8px"></div>`
  const v = () => ({ p: +$("[data-p]", el).value, d: $("[data-d]", el).value, s: Math.max(0, +$("[data-s]", el).value | 0), m: Math.max(0, +$("[data-m]", el).value | 0) })
  const table = async (hot) => {
    const r = G(await DB.qa("SELECT player_id, stat_date, sessions, minutes FROM lab_daily ORDER BY player_id, stat_date"))
    $("[data-tbl]", el).innerHTML = r.rows.length ? grid(r, { rowClass: (i, x) => (hot && x[0] === hot.p && x[1] === hot.d ? "x-keep" : "") }) : `<div class="empty-res">Cədvəl boşdur</div>`
  }
  el.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a
    if (!a) return
    const x = v()
    const base = `INSERT INTO lab_daily (player_id, stat_date, sessions, minutes)\nVALUES (${x.p}, '${x.d}', ${x.s}, ${x.m})`
    const sql = a === "ins" ? base : a === "upd" ? `${base}\nON CONFLICT (player_id, stat_date)\nDO UPDATE SET sessions = lab_daily.sessions + EXCLUDED.sessions,\n              minutes  = lab_daily.minutes  + EXCLUDED.minutes` : a === "non" ? `${base}\nON CONFLICT (player_id, stat_date) DO NOTHING` : "DELETE FROM lab_daily"
    const full = a === "clr" ? sql + ";" : `${sql}\nRETURNING old.sessions AS old_sessions, new.sessions AS new_sessions;`
    $("[data-sql]", el).innerHTML = highlight(full)
    try {
      const r = await DB.q(full)
      const m = $("[data-msg]", el)
      if (a === "clr") m.innerHTML = `<p class="small" style="margin:0">Cədvəl təmizləndi.</p>`
      else if (!r.length) m.innerHTML = `<p class="small" style="margin:0">${pill(null)} Toqquşma oldu: <b>DO NOTHING</b> heç nə etmədi (0 sətir). Köhnə sətir olduğu kimi qaldı.</p>`
      else if (r[0].old_sessions === null) m.innerHTML = `<p class="small" style="margin:0;color:var(--ok)">✓ Yeni sətir <b>yarandı</b> (old = NULL, new.sessions = ${r[0].new_sessions}).</p>`
      else m.innerHTML = `<p class="small" style="margin:0;color:var(--ok)">✓ Mövcud sətir <b>yeniləndi</b>: sessions ${r[0].old_sessions} → ${r[0].new_sessions} (RETURNING old/new, PG 18+).</p>`
    } catch (err) { $("[data-msg]", el).innerHTML = renderError(err, full) }
    table(x)
  })
  table()
}

// ── Vektor axtarışı (pgvector) ──
LABS.vector = async (el, b) => {
  const dims = b.dims || ["d1", "d2", "d3", "d4"]
  const presets = b.presets || []
  // oyunların 4 ölçülü "embedding"-i (əl ilə: döyüş, strategiya, sosial, sakitlik)
  const V = { 1: [0.6, 0.6, 0.8, 0.2], 2: [0.7, 0.2, 0.6, 0.2], 3: [0.0, 0.8, 0.1, 0.9], 4: [1.0, 0.3, 0.7, 0.0], 5: [0.3, 0.9, 0.5, 0.5], 6: [0.7, 0.5, 0.7, 0.2], 7: [0.0, 0.9, 0.1, 0.8], 8: [0.9, 0.3, 0.6, 0.1], 9: [0.5, 0.3, 0.6, 0.4], 10: [0.1, 0.7, 0.0, 0.8] }
  await DB.rawExec(`CREATE TEMP TABLE IF NOT EXISTS lab_game_vec (game_id INT PRIMARY KEY, emb vector(4));
    INSERT INTO lab_game_vec VALUES ${Object.entries(V).map(([k, v]) => `(${k}, '[${v}]')`).join(", ")} ON CONFLICT DO NOTHING;`)
  let q = (presets[0]?.v || [0.5, 0.5, 0.5, 0.5]).slice(), op = "<=>", multi = false
  const OPS = { "<=>": "kosinus məsafəsi", "<->": "Evklid (L2)", "<#>": "mənfi daxili hasil" }
  el.innerHTML = `<div class="row">${presets.map((p, i) => `<button type="button" class="chip" data-pr="${i}" aria-pressed="${i === 0}">${esc(p.t)}</button>`).join("")}</div>
    <div class="vec-sl">${dims.map((d, i) => `<label class="small"><span>${esc(d)}</span><input type="range" min="0" max="1" step="0.1" value="${q[i]}" data-d="${i}" aria-label="${esc(d)}"><output data-o="${i}">${q[i].toFixed(1)}</output></label>`).join("")}</div>
    <div class="row"><label class="small">Operator <select class="sel" data-op>${Object.entries(OPS).map(([k, t]) => `<option value="${k}">${k} ${t}</option>`).join("")}</select></label>
      <label class="small"><input type="checkbox" data-m> yalnız multiplayer (hibrid axtarış)</label></div>
    <pre class="code-ro" data-sql style="padding:10px 0 4px"></pre><div data-r aria-live="polite"></div>
    <details style="margin-top:10px"><summary class="small">Oyunların vektorlarına bax</summary><div data-all style="margin-top:6px"></div></details>`
  const lit = () => `[${q.map((x) => +x.toFixed(1)).join(", ")}]`
  const draw = async () => {
    const sql = `SELECT g.game_name, g.genre,
       ROUND((v.emb ${op} '${lit()}')::numeric, 3) AS distance
FROM lab_game_vec v
JOIN games g ON g.game_id = v.game_id${multi ? "\nWHERE g.is_multiplayer            -- hibrid: adi filtr + vektor" : ""}
ORDER BY v.emb ${op} '${lit()}'
LIMIT 5;`
    $("[data-sql]", el).innerHTML = highlight(sql)
    try {
      const r = await DB.qa(sql)
      const ds = r.rows.map((x) => +x[2]), lo = Math.min(...ds), hi = Math.max(...ds)
      $("[data-r]", el).innerHTML = `<table class="mini" style="width:100%"><thead><tr><th>#</th><th>game_name</th><th>genre</th><th>distance</th></tr></thead><tbody>${r.rows.map((x, i) => `<tr class="${i === 0 ? "x-keep" : ""}"><td>${i + 1}</td><td>${esc(x[0])}</td><td>${esc(x[1])}</td><td style="min-width:160px"><span class="ibar" style="width:${hi === lo ? 100 : 100 - ((ds[i] - lo) / (hi - lo)) * 80}%;background:var(--ai)"></span>${x[2]}</td></tr>`).join("")}</tbody></table><p class="tiny muted" style="margin:4px 0 0">Kiçik məsafə = daha oxşar. Zolaq nə qədər uzundursa, oyun sorğuya bir o qədər yaxındır.</p>`
    } catch (e) { $("[data-r]", el).innerHTML = renderError(e, sql) }
  }
  el.addEventListener("input", (e) => {
    const d = e.target.dataset.d
    if (d === undefined) return
    q[+d] = +e.target.value
    $(`[data-o="${d}"]`, el).textContent = q[+d].toFixed(1)
    $$("[data-pr]", el).forEach((c) => c.setAttribute("aria-pressed", "false"))
    draw()
  })
  el.addEventListener("click", (e) => {
    const p = e.target.closest("[data-pr]")
    if (!p) return
    q = presets[+p.dataset.pr].v.slice()
    $$("[data-d]", el).forEach((s, i) => { s.value = q[i]; $(`[data-o="${i}"]`, el).textContent = q[i].toFixed(1) })
    $$("[data-pr]", el).forEach((c) => c.setAttribute("aria-pressed", c === p))
    draw()
  })
  $("[data-op]", el).onchange = (e) => { op = e.target.value; draw() }
  $("[data-m]", el).onchange = (e) => { multi = e.target.checked; draw() }
  $("details", el).addEventListener("toggle", async (e) => {
    if (!e.target.open || $("[data-all]", el).innerHTML) return
    $("[data-all]", el).innerHTML = grid(G(await DB.qa(`SELECT g.game_name, g.genre, g.is_multiplayer, v.emb::text AS "emb (${dims.join(", ")})" FROM lab_game_vec v JOIN games g ON g.game_id = v.game_id ORDER BY g.game_id`)))
  })
  draw()
}

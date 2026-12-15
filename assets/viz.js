// İnteraktiv vizuallar (Dərs 1 + ümumi). Hamısı brauzerdəki əsl bazadan canlı data oxuyur.
// Mətn məzmunu (izahlar) şifrəli bloklardan gəlir (b.items, b.cap…), burada yalnız interfeys var.
import { $, $$, esc, md, h, sleep, reduced, toast } from "./core.js?v=af922c09"
import * as DB from "./db.js?v=af922c09"
import { highlight } from "./sqlhl.js?v=af922c09"
import { grid, renderError, fmt } from "./cell.js?v=af922c09"

const REG = {}
export function renderViz(name, b = {}) {
  const el = h(`<figure class="viz" data-viz="${esc(name)}"><figcaption class="viz-cap"><span aria-hidden="true">◧</span> <b>${esc(b.cap || CAP[name] || name)}</b><span class="tag pg" style="margin-left:auto">canlı</span></figcaption><div class="vb"></div></figure>`)
  const body = $(".vb", el)
  const f = REG[name]
  if (f) {
    DB.ready()
      .then(() => f(body, b, el))
      .catch((e) => (body.innerHTML = renderError(e)))
  } else {
    import("./labs.js?v=af922c09").then((m) => {
      if (m.LABS[name]) DB.ready().then(() => m.LABS[name](body, b, el)).catch((e) => (body.innerHTML = renderError(e)))
      else body.textContent = "Vizual tapılmadı: " + name
    })
  }
  return el
}
const CAP = {
  pkfk: "PK ↔ FK: xal oyunçuya necə bağlanır",
  er: "GameVerse: 14 cədvəl və əlaqələri",
  acid: "ACID: tranzaksiyanın 4 zəmanəti",
  pipeline: "Sorğunun bazadakı yolu",
  like: "LIKE laboratoriyası",
  nulllogic: "Üç qiymətli məntiq: TRUE, FALSE, NULL",
  paging: "LIMIT / OFFSET ilə səhifələmə",
  cascade: "ON DELETE CASCADE: silmə zənciri",
  tx: "Tranzaksiya qum qutusu",
  joinlab: "JOIN laboratoriyası",
  fanout: "Fan-out: sətirlər niyə çoxalır",
  groupby: "GROUP BY addım-addım",
  order: "Yazılış sırası və icra sırası",
  notin: "NOT IN və NULL tələsi",
  correlated: "Korrelyasiyalı alt sorğu: hər sətir üçün bir dəfə",
  window: "Pəncərə laboratoriyası",
  flow: "CTE boru xətti",
  recursive: "Rekursiya addım-addım",
  nf: "Normallaşma: UNF → 3NF",
  index: "İndeks laboratoriyası: 100 000 sətir",
  upsert: "UPSERT qum qutusu",
  vector: "Vektor axtarışı (pgvector)",
}
const mini = (fields, rows, o = {}) =>
  `<table class="mini">${o.cap ? `<caption class="sr">${esc(o.cap)}</caption>` : ""}<thead><tr>${fields.map((f) => `<th scope="col">${esc(f)}</th>`).join("")}</tr></thead><tbody>${rows.map((r, i) => `<tr ${o.attr ? o.attr(r, i) : ""}>${r.map((v) => `<td>${fmt(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`
const arr = async (sql) => {
  const r = await DB.qa(sql)
  return { fields: r.fields.map((f) => f.name), rows: r.rows }
}

// ---------- PK ↔ FK ----------
REG.pkfk = async (el) => {
  const P = await arr(`SELECT player_id, username FROM players ORDER BY player_id LIMIT 5`)
  const S = await arr(`SELECT score_id, player_id, game_id, score_value FROM scores WHERE player_id <= 5 ORDER BY player_id, score_id LIMIT 9`)
  el.innerHTML = `<div class="two" style="align-items:start">
    <div><p class="small"><b>players</b> · <span class="pill c-ord">PK</span> player_id</p>${mini(P.fields, P.rows, { attr: (r) => `data-p="${r[0]}"` })}</div>
    <div><p class="small"><b>scores</b> · <span class="pill c-join">FK</span> player_id → players</p>${mini(S.fields, S.rows, { attr: (r) => `data-s="${r[1]}" tabindex="0"` })}</div></div>
    <div class="row" style="margin-top:12px"><button type="button" class="btn sm" data-bad>Olmayan oyunçu (999) üçün xal yazmağa çalış</button><span class="small muted">Xal sətrinin üstünə gəl: hansı oyunçuya aid olduğu işıqlanır.</span></div><div class="vout" style="margin-top:10px"></div>`
  const hi = (pid) => $$("tr[data-p]", el).forEach((tr) => tr.classList.toggle("hot", tr.dataset.p === pid))
  $$("tr[data-s]", el).forEach((tr) => {
    tr.addEventListener("mouseenter", () => hi(tr.dataset.s))
    tr.addEventListener("focus", () => hi(tr.dataset.s))
    tr.addEventListener("mouseleave", () => hi(null))
  })
  $("[data-bad]", el).onclick = async () => {
    const sql = "INSERT INTO scores (player_id, game_id, score_value) VALUES (999, 1, 5000);"
    try {
      await DB.run("BEGIN", { silent: true })
      await DB.run(sql, { silent: true })
      $(".vout", el).innerHTML = "Gözlənilmədən keçdi?"
    } catch (e) {
      $(".vout", el).innerHTML = `<pre class="code-ro" style="padding:0 0 6px">${highlight(sql)}</pre>` + renderError(e, sql)
    } finally {
      await DB.run("ROLLBACK", { silent: true })
    }
  }
}

// ---------- ER diaqramı ----------
const POS = {
  friendships: [30, 30], guild_members: [230, 30], guilds: [430, 30], event_logs: [630, 30], daily_player_stats: [830, 30],
  transactions: [30, 165], players: [430, 165], game_sessions: [830, 165],
  inventory: [30, 300], player_achievements: [330, 300], scores: [630, 300],
  items: [30, 435], achievements: [330, 435], games: [830, 435],
}
const BW = 150, BH = 46
export async function erDiagram(el, opts = {}) {
  const fks = (await DB.q(`SELECT c.conrelid::regclass::text AS t, c.confrelid::regclass::text AS r, a.attname AS col, c.confdeltype AS del
     FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`)).filter((f) => POS[f.t] && POS[f.r])
  const cnt = {}
  const counts = await DB.q(Object.keys(POS).map((t) => `SELECT '${t}' AS t, COUNT(*)::int AS n FROM ${t}`).join(" UNION ALL "))
  counts.forEach((c) => (cnt[c.t] = c.n))
  const cx = (t) => POS[t][0] + BW / 2, cy = (t) => POS[t][1] + BH / 2
  const paths = fks.map((f, i) => {
    let d
    if (f.t === f.r) { const x = POS[f.t][0] + BW, y = POS[f.t][1]; d = `M${x - 30} ${y} C ${x - 30} ${y - 26}, ${x + 26} ${y - 26}, ${x + 26} ${y + 14} S ${x} ${y + 14}, ${x} ${y + 14}` }
    else { const x1 = cx(f.t), y1 = cy(f.t), x2 = cx(f.r), y2 = cy(f.r), my = (y1 + y2) / 2; d = Math.abs(y1 - y2) < 10 ? `M${x1} ${y1} L ${x2} ${y2}` : `M${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}` }
    return `<path class="rel" data-a="${f.t}" data-b="${f.r}" d="${d}"><title>${f.t}.${f.col} → ${f.r}${f.del === "c" ? " (ON DELETE CASCADE)" : f.del === "n" ? " (ON DELETE SET NULL)" : ""}</title></path>`
  })
  const boxes = Object.entries(POS).map(([t, [x, y]]) => `<g class="tbl" data-t="${t}" tabindex="0" role="button" aria-label="${t} cədvəli, ${cnt[t]} sətir"><rect x="${x}" y="${y}" width="${BW}" height="${BH}" rx="10"/><text x="${x + 12}" y="${y + 20}">${t}</text><text class="cnt" x="${x + 12}" y="${y + 36}">${cnt[t]} sətir</text></g>`)
  el.innerHTML = `<div class="er-wrap er"><svg viewBox="0 0 1000 500" role="img" aria-label="GameVerse cədvəlləri arasında xarici açar əlaqələri">${paths.join("")}${boxes.join("")}</svg></div><div class="er-panel"><p class="small muted">Cədvələ klik et (və ya Tab + Enter): sütunları, açarları və ilk sətirləri görünəcək. Xətlər xarici açarlardır (FK), birbaşa bazanın <code>pg_constraint</code> kataloqundan oxunub.</p></div>`
  const svg = $("svg", el)
  const pick = async (t) => {
    $$(".tbl", svg).forEach((g) => g.classList.toggle("on", g.dataset.t === t))
    const rel = new Set([t])
    $$("path.rel", svg).forEach((p) => {
      const on = p.dataset.a === t || p.dataset.b === t
      p.classList.toggle("on", on)
      if (on) rel.add(p.dataset.a).add(p.dataset.b)
    })
    $$(".tbl", svg).forEach((g) => g.classList.toggle("dim", !rel.has(g.dataset.t)))
    const cols = await DB.q(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [t])
    const pk = new Set((await DB.q(`SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indrelid=$1::regclass AND i.indisprimary`, [t])).map((r) => r.attname))
    const fk = {}
    fks.filter((f) => f.t === t).forEach((f) => (fk[f.col] = f.r))
    const refBy = fks.filter((f) => f.r === t && f.t !== t).map((f) => `${f.t}.${f.col}`)
    const sample = await DB.qa(`SELECT * FROM ${t} LIMIT 5`)
    const panel = $(".er-panel", el)
    panel.innerHTML = `<div class="two" style="grid-template-columns:minmax(220px,.6fr) 1.4fr"><div><p style="margin:0 0 6px"><b class="mono">${t}</b> · ${cnt[t]} sətir</p>
      <table class="mini"><thead><tr><th>sütun</th><th>tip</th><th></th></tr></thead><tbody>${cols.map((c) => `<tr><td>${pk.has(c.column_name) ? '<b style="color:var(--k-ord)">' + c.column_name + "</b>" : c.column_name}</td><td>${c.data_type.replace("character varying", "varchar").replace("timestamp without time zone", "timestamp")}</td><td>${pk.has(c.column_name) ? '<span class="pill c-ord">PK</span>' : fk[c.column_name] ? `<span class="pill c-join" title="→ ${fk[c.column_name]}">FK→${fk[c.column_name]}</span>` : c.is_nullable === "NO" ? "not null" : ""}</td></tr>`).join("")}</tbody></table>
      ${refBy.length ? `<p class="small" style="margin:8px 0 0">Buna istinad edənlər: ${refBy.map((x) => `<code>${x}</code>`).join(" ")}</p>` : ""}</div>
      <div><p class="small" style="margin:0 0 6px">İlk 5 sətir · <a href="#/konsol?q=${encodeURIComponent(`SELECT * FROM ${t} LIMIT 10;`)}">konsolda aç →</a></p>${grid({ fields: sample.fields.map((f) => ({ name: f.name, type: f.dataTypeID })), rows: sample.rows })}</div></div>`
  }
  svg.addEventListener("click", (e) => { const g = e.target.closest(".tbl"); if (g) pick(g.dataset.t) })
  svg.addEventListener("keydown", (e) => { const g = e.target.closest(".tbl"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pick(g.dataset.t) } })
  if (opts.pick) pick(opts.pick)
}
REG.er = (el) => erDiagram(el)

// ---------- ACID ----------
REG.acid = (el, b) => {
  const items = b.items || []
  const col = ["--k-from", "--k-sel", "--k-grp", "--k-ord"]
  el.innerHTML = `<div class="cards3">${items.map((it, i) => `<div class="fcard" style="cursor:default"><div class="ico" style="color:var(${col[i % 4]});font-weight:800;font-size:1.4rem">${esc(it.l)}</div><h3>${esc(it.n)}</h3><p>${md(it.d)}</p>${it.ex ? `<p class="small" style="margin-top:8px;color:var(--ink3)">${md(it.ex)}</p>` : ""}</div>`).join("")}</div>`
}

// ---------- sorğunun yolu ----------
REG.pipeline = (el, b) => {
  const st = [["Parser", "sintaksis"], ["Analyzer", "adlar və tiplər"], ["Optimizer", "ən ucuz yol"], ["Executor", "plan icrası"], ["Storage", "disk / yaddaş"], ["Result", "nəticə"]]
  const tries = b.tries || [
    { t: "Düzgün sorğu", sql: "SELECT username FROM players WHERE country_code = 'JP';" },
    { t: "Sintaksis xətası", sql: "SELEC username FROM players;" },
    { t: "Olmayan cədvəl", sql: "SELECT * FROM oyuncular;" },
    { t: "Olmayan sütun", sql: "SELECT nickname FROM players;" },
  ]
  el.innerHTML = `<ol class="pipe" style="display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0 0 12px;padding:0">${st.map(([a, d], i) => `<li class="oc" data-st="${i}" style="color:var(--ink3);padding-left:12px"><b>${a}</b><br><span class="tiny" style="font-weight:400">${d}</span></li>`).join("")}</ol>
  <div class="row">${tries.map((t, i) => `<button type="button" class="btn sm" data-try="${i}">${esc(t.t)}</button>`).join("")}</div><pre class="code-ro" data-sql style="padding:10px 0 0"></pre><div class="vout"></div>`
  const lis = $$("[data-st]", el)
  const paint = (upto, bad) => lis.forEach((li, i) => (li.style.color = i < upto ? "var(--k-sel)" : i === upto ? (bad ? "var(--bad)" : "var(--k-sel)") : "var(--ink3)"))
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-try]")
    if (!b) return
    const t = tries[+b.dataset.try]
    $("[data-sql]", el).innerHTML = highlight(t.sql)
    let stop = 5, err = null
    try { await DB.run(t.sql, { silent: true }) } catch (x) { err = x; stop = x.code === "42601" ? 0 : 1 }
    for (let i = 0; i <= stop; i++) { paint(i, err && i === stop); await sleep(reduced() ? 0 : 260) }
    $(".vout", el).innerHTML = err ? renderError(err, t.sql) : `<p class="small" style="color:var(--ok);margin:8px 0 0">✓ Bütün mərhələlərdən keçdi, nəticə qaytarıldı.</p>`
  })
}

// ---------- LIKE laboratoriyası ----------
REG.like = async (el, b) => {
  el.innerHTML = `<div class="row"><label for="likeIn" class="small"><b>username LIKE</b></label><input id="likeIn" type="text" value="${esc(b.start || "%Dragon%")}" spellcheck="false" aria-describedby="likeSay" style="width:220px">
    <label class="small"><input type="checkbox" data-i> ILIKE (hərf ölçüsünə həssas deyil)</label></div>
    <div class="row" style="margin:8px 0">${["Dragon%", "%er", "%_%", "_a%", "%99", "%ninja%", "____"].map((p) => `<button type="button" class="chip" data-p="${esc(p)}">${esc(p)}</button>`).join("")}</div>
    <p class="small" id="likeSay" aria-live="polite"></p><div class="likegrid" style="display:flex;flex-wrap:wrap;gap:6px"></div>`
  const inp = $("#likeIn", el), ci = $("[data-i]", el)
  const go = async () => {
    try {
      const rows = await DB.q(`SELECT username, username ${ci.checked ? "ILIKE" : "LIKE"} $1 AS m FROM players ORDER BY username`, [inp.value])
      const n = rows.filter((r) => r.m).length
      $("#likeSay", el).innerHTML = `<code>WHERE username ${ci.checked ? "ILIKE" : "LIKE"} '${esc(inp.value)}'</code> → <b>${n}</b> / ${rows.length} oyunçu`
      $(".likegrid", el).innerHTML = rows.map((r) => `<span class="pill" style="color:${r.m ? "var(--k-sel)" : "var(--ink3)"};${r.m ? "" : "opacity:.55;text-decoration:line-through"}">${esc(r.username)}</span>`).join("")
    } catch (e) { $("#likeSay", el).innerHTML = renderError(e) }
  }
  inp.addEventListener("input", go)
  ci.addEventListener("change", go)
  el.addEventListener("click", (e) => { const p = e.target.closest("[data-p]"); if (p) { inp.value = p.dataset.p; go() } })
  go()
}

// ---------- NULL məntiqi ----------
REG.nulllogic = async (el) => {
  const V = ["TRUE", "FALSE", "NULL"]
  const r = await DB.q(`SELECT a::text AS a, b::text AS b, (a AND b)::text AS "and", (a OR b)::text AS "or" FROM (VALUES (TRUE),(FALSE),(NULL::bool)) x(a), (VALUES (TRUE),(FALSE),(NULL::bool)) y(b)`)
  const lab = (v) => (v === null ? "NULL" : v === "true" ? "TRUE" : "FALSE")
  const cls = (v) => (v === null ? "c-grp" : v === "true" ? "c-sel" : "c-where")
  const tbl = (op) => `<table class="mini" style="text-align:center"><caption style="text-align:left;font-family:var(--mono);font-weight:700;font-size:.8rem;padding-bottom:4px">A ${op.toUpperCase()} B</caption><thead><tr><th>A \\ B</th>${V.map((v) => `<th>${v}</th>`).join("")}</tr></thead><tbody>${[0, 1, 2].map((i) => `<tr><th>${V[i]}</th>${[0, 1, 2].map((j) => { const x = r[i * 3 + j][op]; return `<td><span class="pill ${cls(x)}">${lab(x)}</span></td>` }).join("")}</tr>`).join("")}</tbody></table>`
  const eq = await DB.q(`SELECT (NULL = NULL)::text AS a, (NULL <> 1)::text AS b, (NULL IS NULL)::text AS c, (NULL IS NOT DISTINCT FROM NULL)::text AS d, (1 = NULL)::text AS e`)
  const e = eq[0]
  el.innerHTML = `<div class="row" style="align-items:flex-start;gap:20px">${tbl("and")}${tbl("or")}
    <table class="mini"><caption style="text-align:left;font-family:var(--mono);font-weight:700;font-size:.8rem;padding-bottom:4px">Müqayisələr (PostgreSQL özü hesabladı)</caption><tbody>
    <tr><td>NULL = NULL</td><td><span class="pill ${cls(e.a)}">${lab(e.a)}</span></td></tr><tr><td>1 = NULL</td><td><span class="pill ${cls(e.e)}">${lab(e.e)}</span></td></tr><tr><td>NULL &lt;&gt; 1</td><td><span class="pill ${cls(e.b)}">${lab(e.b)}</span></td></tr>
    <tr><td>NULL IS NULL</td><td><span class="pill ${cls(e.c)}">${lab(e.c)}</span></td></tr><tr><td>NULL IS NOT DISTINCT FROM NULL</td><td><span class="pill ${cls(e.d)}">${lab(e.d)}</span></td></tr></tbody></table></div>
    <p class="small" style="margin:12px 0 0"><span class="pill c-grp">NULL</span> = "bilmirəm". <b>WHERE yalnız <span style="color:var(--k-sel)">TRUE</span> olan sətirləri saxlayır</b>: FALSE də, NULL da düşür. Ona görə <code>= NULL</code> heç bir sətir qaytarmır, <code>IS NULL</code> isə həmişə TRUE/FALSE verir.</p>`
}

// ---------- səhifələmə ----------
REG.paging = async (el) => {
  const rows = await DB.q(`SELECT username, registration_date::date::text AS reg FROM players ORDER BY registration_date DESC, player_id`)
  el.innerHTML = `<div class="row"><label class="small">Səhifə ölçüsü <input type="range" min="2" max="10" value="5" data-sz> <b data-szv>5</b></label><label class="small">Səhifə <input type="range" min="1" max="4" value="1" data-pg> <b data-pgv>1</b></label></div>
    <pre class="code-ro" data-sql style="padding:8px 0"></pre><div class="row" style="align-items:flex-start;gap:4px" data-cells></div><p class="small" data-say></p>`
  const sz = $("[data-sz]", el), pg = $("[data-pg]", el)
  const draw = () => {
    const s = +sz.value, maxP = Math.ceil(rows.length / s) + 1
    pg.max = maxP
    if (+pg.value > maxP) pg.value = maxP
    const p = +pg.value, off = (p - 1) * s
    $("[data-szv]", el).textContent = s
    $("[data-pgv]", el).textContent = p
    $("[data-sql]", el).innerHTML = highlight(`SELECT username, registration_date\nFROM players\nORDER BY registration_date DESC\nLIMIT ${s} OFFSET ${off};   -- OFFSET = (${p} − 1) × ${s}`)
    $("[data-cells]", el).innerHTML = rows.map((r, i) => `<span class="pill" title="${esc(r.username)} · ${r.reg}" style="min-width:34px;text-align:center;color:${i >= off && i < off + s ? "var(--k-sel)" : i < off ? "var(--k-lim)" : "var(--line2)"};${i < off ? "text-decoration:line-through;opacity:.6" : ""}">${i + 1}</span>`).join("")
    const got = rows.slice(off, off + s)
    $("[data-say]", el).innerHTML = got.length ? `İlk <b>${off}</b> sətir ötürülür (boz, üstüxətli), sonrakı <b>${got.length}</b> sətir qaytarılır: ${got.map((r) => `<code>${esc(r.username)}</code>`).join(" ")}` : `<b>Boş səhifə.</b> Cədvəldə cəmi ${rows.length} sətir var, OFFSET ${off} hamısını ötürür. Səhv deyil, sadəcə data bitib.`
  }
  sz.oninput = pg.oninput = draw
  draw()
}

// ---------- CASCADE ----------
REG.cascade = async (el) => {
  const rules = await DB.q(`SELECT c.conrelid::regclass::text AS t, a.attname AS col, CASE c.confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' ELSE c.confdeltype::text END AS rule
     FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] WHERE c.contype = 'f' AND c.confrelid = 'players'::regclass ORDER BY 1, 2`)
  const players = await DB.q(`SELECT player_id, username FROM players ORDER BY player_id`)
  el.innerHTML = `<div class="row"><label class="small" for="cascP"><b>Oyunçu:</b></label><select id="cascP" style="min-height:40px;border-radius:10px;border:1.5px solid var(--line2);background:var(--card);padding:4px 10px">${players.map((p) => `<option value="${p.player_id}">${p.player_id} · ${esc(p.username)}</option>`).join("")}</select>
    <button type="button" class="btn sm" data-go>Sil (sınaq: BEGIN … ROLLBACK)</button></div><div class="vout" style="margin-top:12px"></div>`
  const show = async (after) => {
    const id = +$("#cascP", el).value
    const q = rules.map((r) => `SELECT '${r.t}' AS t, '${r.col}' AS col, '${r.rule}' AS rule, COUNT(*)::int AS n FROM ${r.t} WHERE ${r.col} = ${id}`).join(" UNION ALL ")
    const before = await DB.q(q)
    let aft = null
    if (after) {
      try {
        await DB.run("BEGIN", { silent: true })
        await DB.run(`DELETE FROM players WHERE player_id = ${id}`, { silent: true })
        aft = await DB.q(q)
      } finally { await DB.run("ROLLBACK", { silent: true }) }
    }
    $(".vout", el).innerHTML = `<table class="mini"><thead><tr><th>cədvəl.sütun</th><th>ON DELETE</th><th>bu oyunçuya aid sətir</th>${aft ? "<th>silmədən sonra</th>" : ""}</tr></thead><tbody>${before.map((r, i) => `<tr class="${aft && aft[i].n < r.n ? "drop" : ""}"><td>${r.t}.${r.col}</td><td><span class="pill ${r.rule === "CASCADE" ? "c-where" : "c-grp"}">${r.rule}</span></td><td style="text-align:right">${r.n}</td>${aft ? `<td style="text-align:right">${aft[i].n}</td>` : ""}</tr>`).join("")}</tbody></table>
      <p class="small" style="margin:10px 0 0">${aft ? `Oyunçu silinəndə <b>${before.reduce((s, r, i) => s + (r.n - aft[i].n), 0)}</b> asılı sətir avtomatik silindi (CASCADE) və ya istinad NULL oldu (SET NULL). Sonra ROLLBACK etdik: bazada heç nə dəyişmədi.` : "Düyməni bas: DELETE tranzaksiya içində işləyəcək, nəticəni göstərib geri qaytaracağıq."}</p>`
  }
  $("#cascP", el).onchange = () => show(false)
  $("[data-go]", el).onclick = () => show(true)
  show(false)
}

// ---------- tranzaksiya qum qutusu ----------
REG.tx = async (el, b) => {
  const steps = b.steps || [
    ["BEGIN;", "Tranzaksiya başlayır"],
    ["UPDATE players SET total_playtime_minutes = 0 WHERE player_id = 1;", "Dəyişiklik (hələ müvəqqəti)"],
    ["SELECT username, total_playtime_minutes FROM players WHERE player_id = 1;", "Tranzaksiyanın içindən baxırıq"],
    ["ROLLBACK;", "Hamısını geri qaytar"],
    ["SELECT username, total_playtime_minutes FROM players WHERE player_id = 1;", "Yenidən baxırıq"],
  ]
  el.innerHTML = `<ol style="list-style:none;margin:0;padding:0;display:grid;gap:6px">${steps.map(([s, d], i) => `<li style="display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:center"><button type="button" class="btn sm" data-s="${i}">${i + 1}. İşlət</button><div><code style="white-space:pre-wrap">${esc(s)}</code> <span class="small muted">${esc(d)}</span></div></li>`).join("")}</ol>
    <p class="small" data-state style="margin:12px 0 6px"></p><div class="vout"></div>`
  const state = () => ($("[data-state]", el).innerHTML = DB.state.inTx === "open" ? '<span class="pill c-ord">Tranzaksiya AÇIQDIR</span> dəyişikliklər hələ qalıcı deyil' : DB.state.inTx === "failed" ? '<span class="pill c-where">Tranzaksiya XƏTADADIR</span> ROLLBACK lazımdır' : '<span class="pill c-sel">Tranzaksiya yoxdur</span> hər əmr dərhal qalıcıdır (autocommit)')
  el.addEventListener("click", async (e) => {
    const bt = e.target.closest("[data-s]")
    if (!bt) return
    const sql = steps[+bt.dataset.s][0]
    try {
      const r = await DB.run(sql)
      const last = r.results[r.results.length - 1]
      $(".vout", el).innerHTML = last.fields.length ? grid(last) : `<p class="small" style="margin:0">✓ ${esc(last.cmd)} ${last.affected ? `(${last.affected} sətir)` : ""}</p>`
    } catch (x) { $(".vout", el).innerHTML = renderError(x, sql) }
    state()
  })
  state()
}

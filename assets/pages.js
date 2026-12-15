// Səhifələr: ana səhifə, konsol, baza, laboratoriya, AI, arayış, şparqalka, "niyə belə?"
import { $, $$, esc, md, h, D, progress, lessonStats, dueCards, sleep, reduced, toast, stickyScroll } from "./core.js?v=82094455"
import * as DB from "./db.js?v=82094455"
import { cell, editor, renderResults, renderError } from "./cell.js?v=82094455"
import { highlight } from "./sqlhl.js?v=82094455"
import { blockEl, partEl } from "./lesson.js?v=82094455"
import { renderViz, erDiagram } from "./viz.js?v=82094455"

const ICO = {
  lab: '<svg viewBox="0 0 24 24"><path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/></svg>',
  xray: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16"/></svg>',
  term: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M12 15h5"/></svg>',
  cards: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/></svg>',
  ai: '<svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zM4 10h16M10 4v16"/></svg>',
  db: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>',
  why: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/></svg>',
}

// ================= ana səhifə =================
export function renderHome(main) {
  const P = progress()
  const nCells = D.lessons.reduce((n, L) => n + L.parts.reduce((m, p) => m + p.blocks.filter((b) => b.sql !== undefined && (b.db || "pg") === "pg").length, 0), 0)
  const nEx = D.exercises.length
  const last = P.last && D.byId[P.last.id]
  const nextL = last || D.lessons.find((L) => lessonStats(L).pct < 100) || D.lessons[0]
  main.innerHTML = ""
  main.style.removeProperty("--lc")
  const hero = h(`<section class="wrap hero">
    <div><div class="eyebrow"><span>PostgreSQL ${esc(DB.state.version.split(" ")[0] || "")} brauzerinin içində</span><span>3 dərs</span><span>${nCells} canlı sorğu</span><span>${nEx} tapşırıq</span></div>
      <h1>SQL-i <span class="strike">oxuma</span>,<br><em>işlət.</em></h1>
      <p class="lead">Müəllimin GameVerse kursu, hər nümunəsi ilə. Hər sorğunu dəyiş, işlət, icrasını addım-addım gör. Server yoxdur: baza bu səhifədədir.</p>
      <div class="hero-cta"><a class="btn primary" href="#/${nextL.id}${P.last ? "" : ""}">${P.last ? "Davam et" : "Başla"}: Dərs ${nextL.no} →</a><a class="btn" href="#/konsol">Konsolu aç</a><a class="btn ghost" href="#/arayis/spargalka">Şparqalka</a></div></div>
    <div class="console-card" aria-label="Canlı nümunə"><div class="cc-head"><span class="lights"><i></i><i></i><i></i></span><span>gameverse=#</span><span style="margin-left:auto" data-ms></span></div>
      <div class="cc-body"><pre class="typed" aria-live="off"></pre><div data-res style="min-height:150px"></div></div></div>
  </section>`)
  main.append(hero)
  typer($(".typed", hero), $("[data-res]", hero), $("[data-ms]", hero))

  // kurs xəritəsi: nəticə cədvəli
  const sec = h(`<section class="wrap"><div class="section-h"><h2>Kurs xəritəsi</h2><span class="q">-- bu cədvəl də bazadandır: kurs.dersler + menim.oxunan</span></div><div class="rs"><div class="rs-q">${highlight(`SELECT ders, movzular, tapsiriqlar, irelileyis\nFROM kurs.dersler JOIN kurs.bolmeler USING (ders_no)\nGROUP BY ders_no ORDER BY ders_no;`)}</div>
    <table><thead><tr><th class="rn">#</th><th>ders</th><th class="hide-m">movzular</th><th>tapsiriqlar</th><th>irelileyis</th></tr></thead><tbody></tbody></table></div></section>`)
  const tb = $("tbody", sec)
  for (const L of D.lessons) {
    const s = lessonStats(L)
    const tr = h(`<tr class="lrow" style="--c:var(--${L.id})"><td class="rn">${L.no}</td>
      <td><span class="lno" style="background:var(--${L.id})">${L.no}</span><a class="ltitle" href="#/${L.id}">${esc(L.title)}</a><div class="small muted" style="margin-top:4px">${esc(L.level)} · ~${L.min} dəq · ${esc(L.en)}</div></td>
      <td class="hide-m"><div class="topics">${L.parts.map((p) => `<a href="#/${L.id}/${p.id}" class="${P.read[`${L.id}/${p.id}`] ? "done" : ""}">${esc(p.title)}</a>`).join("")}</div></td>
      <td class="nowrap"><a href="#/${L.id}/tapsiriq" class="pct">${s.solved}/${s.ex}</a></td>
      <td style="min-width:120px"><div class="bar"><i style="width:${s.pct}%"></i></div><span class="pct">${s.pct}%</span></td></tr>`)
    tr.addEventListener("click", (e) => { if (!e.target.closest("a")) location.hash = "#/" + L.id })
    tb.append(tr)
  }
  main.append(sec)

  // bu gün
  const due = dueCards().length
  const solved = Object.values(P.ex).filter((x) => x.ok).length
  const read = Object.keys(P.read).length
  const parts = D.lessons.reduce((n, L) => n + L.parts.length, 0)
  main.append(h(`<section class="wrap"><div class="section-h"><h2>Bu gün</h2></div><div class="today">
    <a class="stat" href="#/tekrar" style="text-decoration:none"><b style="color:var(--k-hav)">${due}</b><span>təkrar kartı vaxtı çatıb →</span></a>
    <a class="stat" href="#/tekrar/qarisiq" style="text-decoration:none"><b>${solved}/${nEx}</b><span>tapşırıq həll olunub</span></a>
    <div class="stat"><b>${read}/${parts}</b><span>bölmə oxunub</span></div>
    <a class="stat" href="#/tekrar/sehv" style="text-decoration:none"><b>${D.bugs.length}</b><span>"səhvi tap" tapşırığı</span></a></div></section>`))

  // alətlər
  const tools = [
    ["#/lab", ICO.lab, "var(--k-join)", "Laboratoriya", "JOIN, GROUP BY, pəncərə funksiyaları, indeks: sürüşdür, klik et, nəticənin necə dəyişdiyini gör."],
    ["#/l1/select", ICO.xray, "var(--k-grp)", "Sorğu rentgeni", "Hər nümunədə “Rentgen”: sorğu icra sırası ilə, FROM-dan LIMIT-ə qədər addım-addım."],
    ["#/konsol", ICO.term, "var(--k-sel)", "Konsol", "Boş vərəq + psql əmrləri (\\dt, \\d players). Xətalar Azərbaycan dilində izah olunur."],
    ["#/tekrar", ICO.cards, "var(--k-hav)", "Təkrar", "Aralı təkrar kartları, səhvi tap, qarışıq məşq. Unutmağa qarşı elmi üsullar."],
    ["#/ai", ICO.ai, "var(--ai)", "SQL və AI", "Text-to-SQL, AI-nin yazdığı SQL-i yoxlamaq, pgvector ilə semantik axtarış (canlı)."],
    ["#/baza", ICO.db, "var(--k-from)", "Baza və qurulum", "ER diaqramı, Docker ilə qurulum, MySQL/PostgreSQL init skriptləri."],
    ["#/arayis", ICO.book, "var(--k-ord)", "MySQL ↔ PostgreSQL", "Fərqlər cədvəli, eyni işin iki dialektdə yazılışı."],
    ["#/niye", ICO.why, "var(--ink2)", "Niyə belə qurulub?", "Bu saytın arxasındakı öyrənmə elmi və mənbələr."],
  ]
  main.append(h(`<section class="wrap"><div class="section-h"><h2>Alətlər</h2></div><div class="cards3">${tools.map(([u, i, c, t, p]) => `<a class="fcard" href="${u}"><div class="ico" style="color:${c}">${i}</div><h3>${t}</h3><p>${p}</p></a>`).join("")}</div></section>`))
}

async function typer(pre, res, ms) {
  const qs = D.extra.heroQueries || [
    "SELECT username, country_code\nFROM players\nWHERE subscription_tier = 'vip'\nORDER BY total_playtime_minutes DESC\nLIMIT 4;",
    "SELECT genre, COUNT(*) AS games,\n       ROUND(AVG(rating), 2) AS avg_rating\nFROM games\nGROUP BY genre\nORDER BY avg_rating DESC\nLIMIT 4;",
    "SELECT username, score_value,\n       RANK() OVER (ORDER BY score_value DESC) AS rnk\nFROM scores JOIN players USING (player_id)\nLIMIT 4;",
  ]
  let i = 0
  while (pre.isConnected) {
    const q = qs[i++ % qs.length]
    if (reduced()) pre.innerHTML = highlight(q)
    else
      for (let k = 1; k <= q.length && pre.isConnected; k += 2) {
        pre.innerHTML = highlight(q.slice(0, k)) + '<span class="caret"></span>'
        await sleep(18)
      }
    if (!pre.isConnected) return
    pre.innerHTML = highlight(q)
    try {
      await DB.ready()
      const t0 = performance.now()
      const r = await DB.qa(q)
      ms.textContent = `${r.rows.length} sətir · ${(performance.now() - t0).toFixed(1)} ms`
      res.innerHTML = `<div class="fade-in">${(await import("./cell.js?v=82094455")).grid({ fields: r.fields.map((f) => ({ name: f.name, type: f.dataTypeID })), rows: r.rows })}</div>`
    } catch (e) { res.innerHTML = "" }
    await sleep(reduced() ? 6000 : 4200)
  }
}

// ================= konsol =================
const HKEY = "cs.history.v1"
export async function renderConsole(main, q) {
  main.innerHTML = ""
  main.style.removeProperty("--lc")
  const lay = h(`<div class="wrap konsol"><aside class="schema" aria-label="Sxem"><p class="small" style="padding:10px 12px 4px;margin:0"><b>Cədvəllər</b> <span class="muted">· adına klik: sorğuya əlavə et</span></p><div data-tree><p class="small muted" style="padding:0 12px">yüklənir…</p></div></aside>
    <section><h1 style="font-size:1.6rem;margin:0 0 4px">SQL konsolu</h1><p class="small muted" style="margin:0 0 12px">Bir neçə əmri <code>;</code> ilə ayır. <kbd>Ctrl</kbd>+<kbd>Enter</kbd> işlət. psql əmrləri: <code>\\dt</code>, <code>\\d players</code>, <code>\\?</code>. Öz irəliləyişin: <code>menim</code> sxemi.</p><div class="cell" style="margin-top:0" data-cell></div><div class="history" data-hist></div></section></div>`)
  main.append(lay)
  const hist = JSON.parse(localStorage.getItem(HKEY) || "[]")
  const start = q || hist[0] || "-- GameVerse bazası. Bir şey soruş:\nSELECT g.game_name, COUNT(s.session_id) AS sessions\nFROM games g\nLEFT JOIN game_sessions s ON s.game_id = g.game_id\nGROUP BY g.game_name\nORDER BY sessions DESC;"
  const box = $("[data-cell]", lay)
  box.append(h(`<div class="c-head"><span class="c-title">gameverse=#</span><div class="c-act"><button class="btn sm run" data-a="run">▶ İşlət</button><button class="btn sm ghost" data-a="plan">Plan</button><button class="btn sm ghost" data-a="fmt">Böyük hərf</button><button class="btn sm ghost" data-a="reset">↺ Bazanı sıfırla</button></div></div>`))
  const ed = editor(start, { label: "SQL konsolu", onRun: () => go() })
  $(".ed pre", ed.el).style.minHeight = "9em"
  box.append(ed.el)
  const out = h(`<div class="c-out" hidden aria-live="polite"></div>`)
  box.append(out)
  const drawHist = () => ($("[data-hist]", lay).innerHTML = hist.slice(0, 12).map((s, i) => `<button class="chip" data-h="${i}" title="${esc(s)}">${esc(s.replace(/--[^\n]*\n/g, "").replace(/\s+/g, " ").slice(0, 46))}</button>`).join(""))
  async function go() {
    const sql = ed.value
    out.hidden = false
    ed.clearMark()
    try {
      out.innerHTML = renderResults(await DB.run(sql))
    } catch (e) {
      out.innerHTML = renderError(e, sql)
      if (e.position) ed.markError(+e.position)
    }
    const k = hist.indexOf(sql)
    if (k >= 0) hist.splice(k, 1)
    hist.unshift(sql)
    hist.length = Math.min(hist.length, 30)
    try { localStorage.setItem(HKEY, JSON.stringify(hist)) } catch {}
    drawHist()
    if (DB.isWrite(sql)) tree()
  }
  box.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a
    if (a === "run") go()
    if (a === "plan") { const { showPlan } = await import("./cell.js?v=82094455"); showPlan(box, ed.value) }
    if (a === "fmt") ed.value = ed.value.replace(/\b(select|from|where|join|left|right|inner|outer|full|on|group by|order by|having|limit|offset|and|or|not|in|is|null|as|distinct|count|sum|avg|min|max|with|union|all|case|when|then|else|end|insert|into|values|update|set|delete|desc|asc|between|like|ilike|over|partition by)\b/gi, (m) => m.toUpperCase())
    if (a === "reset") { await DB.reset(); toast("Baza ilkin vəziyyətə qaytarıldı"); tree() }
  })
  $("[data-hist]", lay).addEventListener("click", (e) => { const b = e.target.closest("[data-h]"); if (b) { ed.value = hist[+b.dataset.h]; ed.focus() } })
  drawHist()
  async function tree() {
    const cols = await DB.q(`SELECT c.table_schema s, c.table_name t, c.column_name col, c.data_type dt,
       EXISTS (SELECT 1 FROM information_schema.key_column_usage k JOIN information_schema.table_constraints tc ON tc.constraint_name = k.constraint_name AND tc.table_schema = k.table_schema WHERE tc.constraint_type = 'PRIMARY KEY' AND k.table_name = c.table_name AND k.column_name = c.column_name AND k.table_schema = c.table_schema) pk,
       EXISTS (SELECT 1 FROM information_schema.key_column_usage k JOIN information_schema.table_constraints tc ON tc.constraint_name = k.constraint_name AND tc.table_schema = k.table_schema WHERE tc.constraint_type = 'FOREIGN KEY' AND k.table_name = c.table_name AND k.column_name = c.column_name AND k.table_schema = c.table_schema) fk
     FROM information_schema.columns c JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema AND t.table_type = 'BASE TABLE'
     WHERE c.table_schema IN ('public', 'menim', 'kurs') ORDER BY c.table_schema <> 'public', c.table_schema, c.table_name, c.ordinal_position`)
    const by = {}
    cols.forEach((c) => ((by[(c.s === "public" ? "" : c.s + ".") + c.t] ??= []).push(c)))
    $("[data-tree]", lay).innerHTML = Object.entries(by).map(([t, cs]) => `<details><summary><span data-ins="${t}">${t}</span><small>${cs.length}</small></summary><ul>${cs.map((c) => `<li><span class="${c.pk ? "pk" : c.fk ? "fk" : ""}" data-ins="${c.col}">${c.col}${c.pk ? " 🔑" : c.fk ? " →" : ""}</span><span>${c.dt.replace("character varying", "varchar").replace("timestamp without time zone", "timestamp").replace("timestamp with time zone", "timestamptz")}</span></li>`).join("")}</ul></details>`).join("")
  }
  $("[data-tree]", lay).addEventListener("click", (e) => {
    const s = e.target.closest("[data-ins]")
    if (!s || !ed.ta) return
    e.preventDefault()
    const ta = ed.ta, a = ta.selectionStart
    ta.setRangeText(s.dataset.ins, a, ta.selectionEnd, "end")
    ta.dispatchEvent(new Event("input"))
    ta.focus()
  })
  await DB.ready()
  tree()
  if (q) go()
}

// ================= baza =================
export function renderBase(main, sub) {
  const X = D.extra
  main.innerHTML = ""
  main.style.removeProperty("--lc")
  main.append(h(`<header class="page-h wrap"><h1>Baza: GameVerse</h1><p>${md(X.setup?.lead || "Kursun bütün nümunələri bu bazada işləyir. Burada o, brauzerdə PGlite ilə yaşayır, kompüterində isə Docker ilə qaldırılır.")}</p></header>`))
  const tabs = [["", "ER diaqramı"], ["qurulum", "Docker ilə qurulum"], ["skript", "Init skriptləri"]]
  main.append(h(`<div class="wrap"><div class="tabs">${tabs.map(([k, t]) => `<a class="chip ${(sub || "") === k ? "on" : ""}" href="#/baza${k ? "/" + k : ""}">${t}</a>`).join("")}<button type="button" class="chip" data-reset style="margin-left:auto">↺ Bazanı sıfırla</button></div><div class="bz"></div></div>`))
  $("[data-reset]", main).onclick = async () => { await DB.reset(); toast("Baza ilkin vəziyyətə qaytarıldı"); if (!sub) renderBase(main, sub) }
  const el = $(".bz", main)
  if (sub === "qurulum") {
    const ctx = mkctx("setup")
    ;(X.setup?.blocks || []).forEach((b) => el.append(blockEl(b, ctx)))
    el.classList.add("prose")
  } else if (sub === "skript") {
    el.append(h(`<p class="muted">Müəllimin <code>scripts/</code> qovluğundakı init skriptləri (Docker konteyneri ilk dəfə başlayanda bunları avtomatik işlədir və bazanı yaradıb data ilə doldurur) və kök qovluqdakı <code>docker-compose.yml</code>, <code>.env.example</code>, <code>.gitignore</code> faylları, olduğu kimi.</p>`))
    for (const [name, txt, lang] of [["init-postgres.sql", X.initSql, "PostgreSQL"], ["init-mysql.sql", X.initMysql, "MySQL"], ["docker-compose.yml", X.compose, "Docker Compose"], [".env.example", X.envExample, "mühit dəyişənləri nümunəsi"], [".gitignore", X.gitignore, "git-ə düşməyəcək fayllar"]]) {
      if (!txt) continue
      const d = h(`<details class="cell" style="margin:10px 0"><summary class="c-head" style="cursor:pointer"><span class="c-title">${name}</span><span class="tag">${lang}</span><span class="small muted">${txt.split("\n").length} sətir</span><button type="button" class="btn sm ghost" data-dl>⇩ Yüklə</button></summary><pre class="code-ro" style="max-height:520px;overflow:auto"></pre></details>`)
      d.addEventListener("toggle", () => { const p = $("pre", d); if (d.open && !p.innerHTML) p.innerHTML = name.endsWith(".sql") ? highlight(txt) : esc(txt) })
      $("[data-dl]", d).onclick = (e) => { e.preventDefault(); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" })); a.download = name; a.click() }
      el.append(d)
    }
  } else {
    const v = h(`<figure class="viz"><figcaption class="viz-cap"><b>14 cədvəl, xarici açarlar canlı kataloqdan</b></figcaption><div class="vb"></div></figure>`)
    el.append(v)
    DB.ready().then(() => erDiagram($(".vb", v), { pick: "players" }))
    const ctx = mkctx("base")
    ;(X.baseBlocks || []).forEach((b) => el.append(blockEl(b, ctx)))
  }
}
let ck = 0
const mkctx = (p) => {
  let n = 0, a = 0
  return { key: () => `${p}/${n++}`, anchor: () => `${p}-${a++}-${ck++}` }
}

// ================= laboratoriya =================
export function renderLab(main, sub) {
  const labs = D.extra.labs || []
  main.innerHTML = ""
  main.style.removeProperty("--lc")
  main.append(h(`<header class="page-h wrap"><h1>Laboratoriya</h1><p>Hər laboratoriya bir anlayışı əlinlə hiss etmək üçündür: sürüşdür, seç, dəyiş və bazanın necə cavab verdiyinə bax. Hamısı əsl PostgreSQL üzərində işləyir.</p></header>`))
  const nav = h(`<div class="wrap"><div class="tabs">${labs.map((l) => `<a class="chip ${sub === l.id ? "on" : ""}" href="#/lab/${l.id}">${esc(l.t)}</a>`).join("")}</div><div class="lb"></div></div>`)
  main.append(nav)
  const el = $(".lb", nav)
  const show = labs.filter((l) => !sub || l.id === sub)
  for (const l of show) {
    const s = h(`<section class="part" id="lab-${l.id}"><div class="part-h"><span class="pn" style="color:var(--k-join)">LAB</span><h2>${esc(l.t)}</h2>${l.from ? `<a class="pm" href="#/${l.from}">dərsdə →</a>` : ""}</div><div class="prose" style="max-width:none"></div></section>`)
    const ctx = mkctx("lab-" + l.id)
    if (l.p) $(".prose", s).append(h(`<p style="max-width:74ch">${md(l.p)}</p>`))
    $(".prose", s).append(renderViz(l.viz, l))
    ;(l.blocks || []).forEach((b) => $(".prose", s).append(blockEl(b, ctx)))
    el.append(s)
  }
}

// ================= ümumi məzmun səhifəsi (AI, arayış, niyə) =================
export function renderDoc(main, doc, sub, base) {
  main.innerHTML = ""
  main.style.setProperty("--lc", doc.color || "var(--ai)")
  main.append(h(`<header class="page-h wrap">${doc.kicker ? `<span class="tag ${doc.tag || "new"}">${esc(doc.kicker)}</span>` : ""}<h1 style="margin-top:8px">${esc(doc.title)}</h1><p>${md(doc.lead || "")}</p></header>`))
  const lay = h(`<div class="wrap layout"><nav class="rail" aria-label="Bölmələr"><ol></ol></nav><article></article></div>`)
  main.append(lay)
  $("ol", lay).innerHTML = doc.parts.map((p, i) => `<li><a href="#/${base}/${p.id}"><span class="n">${i + 1}</span><span>${esc(p.title)}</span></a></li>`).join("")
  const fakeL = { id: base, no: "", parts: doc.parts }
  doc.parts.forEach((p, i) => {
    p.no = i + 1
    const s = partEl({ ...fakeL, no: doc.no || "" }, p, { noEnd: true })
    $(".pn", s).textContent = String(i + 1).padStart(2, "0")
    if (!p.min) $(".pm", s).remove()
    $("article", lay).append(s)
  })
  const links = $$(".rail a", lay)
  const io = new IntersectionObserver((ents) => ents.forEach((e) => e.isIntersecting && links.forEach((a) => a.classList.toggle("cur", a.getAttribute("href").endsWith("/" + e.target.id)))), { rootMargin: "-30% 0px -60% 0px" })
  $$(".part", lay).forEach((s) => io.observe(s))
  if (sub) stickyScroll(sub)
  else window.scrollTo(0, 0)
}

// ================= şparqalka =================
export function renderSheet(main) {
  const S = D.extra.sheet || []
  main.innerHTML = ""
  main.style.removeProperty("--lc")
  main.append(h(`<header class="page-h wrap"><a class="small" href="#/arayis">← Arayış</a><h1>Şparqalka</h1><p>Bütün kurs bir səhifədə. Çap et (<kbd>Ctrl</kbd>+<kbd>P</kbd>) və ya PDF kimi saxla: çapda iki sütuna düzülür. <button class="btn sm no-print" onclick="print()">🖨 Çap et</button></p></header>`))
  main.append(h(`<div class="wrap sheet sheet-grid">${S.map((s) => `<section><h3 style="color:var(${s.c || "--ink"})">${esc(s.t)}</h3>${s.pre ? `<pre class="code-ro" style="padding:0">${highlight(s.pre)}</pre>` : ""}${s.ul ? `<ul>${s.ul.map((x) => `<li>${md(x)}</li>`).join("")}</ul>` : ""}${s.p ? `<p>${md(s.p)}</p>` : ""}</section>`).join("")}</div>`))
}

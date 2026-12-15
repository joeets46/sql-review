// Dərs səhifəsi: başlıq, bölmələr (rail), bloklar, quiz, "yadda saxla", növbəti addımlar
import { $, $$, esc, md, h, D, progress, saveProgress, lessonStats, toast, stickyScroll } from "./core.js?v=af922c09"
import { cell } from "./cell.js?v=af922c09"
import { renderViz } from "./viz.js?v=af922c09"

const BOX_T = { tip: "Məsləhət", plus: "Əlavə", warn: "Diqqət", fix: "Düzəliş", new: "Yeni", ai: "AI dövründə", anl: "Bənzətmə", info: "Qeyd" }

export function blockEl(b, ctx) {
  if (b.box) {
    const tag = b.box === "plus" ? '<span class="tag plus" style="float:right">Əlavə</span>' : b.box === "fix" ? '<span class="tag fix" style="float:right">Düzəliş</span>' : b.box === "new" ? '<span class="tag new" style="float:right">Yeni</span>' : b.box === "ai" ? '<span class="tag new" style="float:right">AI</span>' : ""
    const body = Array.isArray(b.p) ? b.p.map((x) => `<p>${md(x)}</p>`).join("") : `<p>${md(b.p)}</p>`
    return h(`<aside class="box ${b.box}" aria-label="${esc(BOX_T[b.box] || "")}">${tag}<span class="bt">${md(b.t || BOX_T[b.box] || "")}</span>${body}</aside>`)
  }
  if (b.h) return h(`<h3 id="${ctx.anchor()}">${md(b.h)}</h3>`)
  if (b.p) return h(`<p>${md(b.p)}</p>`)
  if (b.ul) return h(`<ul>${b.ul.map((x) => `<li>${md(x)}</li>`).join("")}</ul>`)
  if (b.ol) return h(`<ol>${b.ol.map((x) => `<li>${md(x)}</li>`).join("")}</ol>`)
  if (b.pre) return h(`<pre class="plain">${esc(b.pre)}</pre>`)
  if (b.tbl) {
    const [hd, ...rows] = b.tbl
    return h(`<div class="tbl-wrap" tabindex="0" role="region" aria-label="${esc(b.cap || "Cədvəl")}"><table class="t">${b.cap ? `<caption class="sr">${esc(b.cap)}</caption>` : ""}<thead><tr>${hd.map((x) => `<th scope="col">${md(x)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${md(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`)
  }
  if (b.sql !== undefined) return cell(b, { key: ctx.key(), xrayAll: ctx.xrayAll }).el
  if (b.viz) return renderViz(b.viz, b)
  if (b.quiz) return quiz(b.quiz, b.t)
  if (b.cmp) {
    // uzun sətirli kod yan-yana sığmır: belə müqayisələr həmişə alt-alta düzülür
    const longest = Math.max(0, ...b.cmp.flatMap((c) => String(c.sql ?? c.pre ?? "").split("\n").map((l) => l.length)))
    const el = h(`<div class="two cmp${longest > 58 ? " stack" : ""}"></div>`)
    b.cmp.forEach((c) => {
      const col = h(`<div class="${c.good ? "good" : c.bad ? "bad" : ""}">${c.lbl ? `<span class="lbl">${esc(c.lbl)}</span>` : ""}</div>`)
      col.append(c.sql !== undefined ? cell(c, { key: ctx.key() }).el : blockEl(c, ctx))
      el.append(col)
    })
    return el
  }
  return h(`<p class="muted">[?]</p>`)
}

export function quiz(items, title) {
  const el = h(`<section class="quiz" aria-label="Özünü yoxla"><h3><span class="pill c-ord">?</span> ${esc(title || "Özünü yoxla")}</h3></section>`)
  items.forEach((q) => {
    const it = h(`<div class="qitem"><p class="qq">${md(q.q)}</p><div class="opts" role="group" aria-label="Variantlar">${q.o.map((o, i) => `<button type="button" class="opt" data-i="${i}">${md(o)}</button>`).join("")}</div><p class="verdict" aria-live="polite"></p></div>`)
    it.addEventListener("click", (e) => {
      const b = e.target.closest(".opt")
      if (!b || b.disabled) return
      const i = +b.dataset.i
      $$(".opt", it).forEach((o, k) => {
        o.disabled = true
        if (k === q.a) o.classList.add("right")
        else if (k === i) o.classList.add("wrong")
      })
      $(".verdict", it).innerHTML = `<b class="${i === q.a ? "ok" : "no"}">${i === q.a ? "Düzdür." : "Yox."}</b> ${md(q.why || "")}`
    })
    el.append(it)
  })
  return el
}

export function partEl(L, p, opts = {}) {
  let n = 0,
    a = 0
  const ctx = { key: () => `${L.id}/${p.id}/${n++}`, anchor: () => `${p.id}-${a++}`, xrayAll: false }
  const sec = h(`<section class="part" id="${p.id}" aria-labelledby="${p.id}-h"><div class="part-h"><span class="pn">${L.no}.${p.no}</span><h2 id="${p.id}-h">${esc(p.title)}</h2><span class="pm">~${p.min} dəq</span></div><div class="prose"></div></section>`)
  const body = $(".prose", sec)
  for (const b of p.blocks) body.append(blockEl(b, ctx))
  if (!opts.noEnd) {
    const P = progress()
    const k = `${L.id}/${p.id}`
    const end = h(`<div class="part-end" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:22px"><button type="button" class="btn ${P.read[k] ? "" : "primary"}" data-read>${P.read[k] ? "✓ Oxunub" : "Bölməni bitirdim ✓"}</button><span class="small muted">${P.read[k] ? "Təkrar üçün kartlar <a href=\"#/tekrar\">Təkrar</a> bölməsindədir." : "Bitirəndə işarələ: irəliləyiş ana səhifədə və <code>menim.oxunan</code> cədvəlində görünür."}</span></div>`)
    $("[data-read]", end).onclick = (e) => {
      const P = progress()
      if (P.read[k]) delete P.read[k]
      else P.read[k] = Date.now()
      saveProgress()
      e.target.textContent = P.read[k] ? "✓ Oxunub" : "Bölməni bitirdim ✓"
      e.target.classList.toggle("primary", !P.read[k])
      $(`.rail a[href$="/${p.id}"]`)?.classList.toggle("read", !!P.read[k])
      if (P.read[k]) toast(`${L.no}.${p.no} oxundu ✓`)
    }
    body.append(end)
  }
  return sec
}

export function renderLesson(main, L, sub) {
  const st = lessonStats(L)
  const cells = L.parts.reduce((n, p) => n + p.blocks.filter((b) => b.sql !== undefined && (b.db || "pg") === "pg").length, 0)
  main.innerHTML = ""
  main.style.setProperty("--lc", `var(--${L.id})`)
  const head = h(`<header class="lhead wrap"><span class="big" aria-hidden="true">0${L.no}</span>
    <span class="kicker">Dərs ${L.no} · ${esc(L.level)} · ${esc(L.en)}</span>
    <h1>${esc(L.title)}</h1><p class="lead">${md(L.lead)}</p>
    <ul class="goals" aria-label="Öyrənmə məqsədləri">${L.goals.map((g) => `<li>${md(g)}</li>`).join("")}</ul>
    <div class="lmeta"><span class="chip">⏱ ~${L.min} dəq</span>${L.pre ? `<span class="chip">Əvvəlcə: ${esc(L.pre)}</span>` : ""}<span class="chip">${L.parts.length} bölmə</span><span class="chip">${cells} canlı sorğu</span><a class="chip" href="#/${L.id}/tapsiriq">${(L.exercises || []).length} tapşırıq · ${st.solved} həll</a><a class="chip" href="#/tekrar">${(L.cards || []).length} yaddaş kartı</a><button type="button" class="chip" data-teach>▶ Təqdimat rejimi</button></div>
  </header>`)
  main.append(head)
  const lay = h(`<div class="wrap layout"><nav class="rail" aria-label="Dərsin bölmələri"><ol></ol><div class="rail-extra"></div></nav><article class="lesson"></article></div>`)
  main.append(lay)
  const P = progress()
  $("ol", lay).innerHTML = L.parts.map((p) => `<li><a href="#/${L.id}/${p.id}" class="${P.read[`${L.id}/${p.id}`] ? "read" : ""}"><span class="n">${L.no}.${p.no}</span><span>${esc(p.title)}</span></a></li>`).join("") + `<li><a href="#/${L.id}/yekun"><span class="n">✦</span><span>Yekun və yadda saxla</span></a></li>`
  $(".rail-extra", lay).innerHTML = `<a class="btn sm" href="#/${L.id}/tapsiriq">✎ Tapşırıqlar (${(L.exercises || []).length})</a><a class="btn sm ghost" href="#/tekrar/sehv">🐞 Səhvi tap (${(L.bugs || []).length})</a><button type="button" class="btn sm ghost" data-reset>↺ Bazanı sıfırla</button>`
  const art = $("article", lay)
  for (const p of L.parts) art.append(partEl(L, p))
  // yekun
  const fin = h(`<section class="part" id="yekun"><div class="part-h"><span class="pn">✦</span><h2>Yekun: yadda saxla</h2></div><div class="prose"></div></section>`)
  $(".prose", fin).innerHTML = `<ol class="takeaways">${L.takeaways.map((t) => `<li>${md(t)}</li>`).join("")}</ol>
    ${L.next?.length ? `<h3>Növbəti dərsdə</h3><ul>${L.next.map((t) => `<li>${md(t)}</li>`).join("")}</ul>` : ""}
    <div class="cards3" style="margin-top:20px">
      <a class="fcard" href="#/${L.id}/tapsiriq"><div class="ico" style="color:var(--lc)"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg></div><h3>Tapşırıqlar</h3><p>${(L.exercises || []).length} tapşırıq, avtomatik yoxlama, ipucu və həll.</p></a>
      <a class="fcard" href="#/tekrar"><div class="ico" style="color:var(--k-hav)"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/></svg></div><h3>Yaddaş kartları</h3><p>Aralı təkrar: unutmağa başladığın anda yenidən soruşur.</p></a>
      <a class="fcard" href="#/tekrar/sehv"><div class="ico" style="color:var(--k-where)"><svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="6"/><path d="M12 7V4M6 13H3m18 0h-3M7.5 8.5 5.5 6.5m11 2 2-2M12 13v3"/></svg></div><h3>Səhvi tap</h3><p>Real həyatdakı tipik səhvlər: nəyin səhv olduğunu tap.</p></a>
    </div>`
  const nx = D.lessons.find((x) => x.no === L.no + 1)
  if (nx) $(".prose", fin).append(h(`<p style="margin-top:22px"><a class="btn primary" href="#/${nx.id}">Dərs ${nx.no}: ${esc(nx.title)} →</a></p>`))
  art.append(fin)

  // rail: cari bölmə
  const links = $$(".rail a", lay)
  const io = new IntersectionObserver(
    (ents) => {
      for (const e of ents)
        if (e.isIntersecting) {
          links.forEach((a) => a.classList.toggle("cur", a.getAttribute("href").endsWith("/" + e.target.id)))
        }
    },
    { rootMargin: "-30% 0px -60% 0px" },
  )
  $$(".part", art).forEach((s) => io.observe(s))
  lay.addEventListener("click", async (e) => {
    if (e.target.closest("[data-reset]")) {
      const DB = await import("./db.js?v=af922c09")
      await DB.reset()
      toast("Baza ilkin vəziyyətə qaytarıldı")
    }
  })
  $("[data-teach]", head).onclick = async () => { const T = await import("./teach.js?v=af922c09"); T.teach(L, { start: T.visiblePart() }) }
  P.last = { id: L.id, t: Date.now() }
  saveProgress()
  if (sub) stickyScroll(sub)
  else window.scrollTo(0, 0)
}

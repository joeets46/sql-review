// Təkrar: aralı təkrar kartları (SRS), "səhvi tap", qarışıq məşq, statistika
import { $, $$, esc, md, h, D, progress, saveProgress, dueCards, newCards, gradeCard, nextIvl, ivlLabel, settings, toast, lessonStats } from "./core.js?v=af922c09"
import { cell } from "./cell.js?v=af922c09"
import { exercise } from "./exercises.js?v=af922c09"
import { isWrite } from "./db.js?v=af922c09"

export function renderReview(main, sub) {
  main.innerHTML = ""
  main.append(h(`<header class="page-h wrap"><h1>Təkrar</h1><p>Unutma əyrisinə qarşı üç alət: <b>aralı təkrar</b> (kart düz cavablandıqca daha gec qayıdır), <b>səhvi tap</b> (tipik səhvləri görmək bacarığı) və <b>qarışıq məşq</b> (müxtəlif dərslərdən tapşırıqlar qarışıq gəlir: beyin hansı üsulu seçəcəyini öyrənir).</p></header>`))
  const tabs = [["", "Kartlar"], ["sehv", "Səhvi tap"], ["qarisiq", "Qarışıq məşq"], ["stat", "Statistika"]]
  const nav = h(`<div class="wrap"><div class="tabs" role="tablist">${tabs.map(([k, t]) => `<a class="chip ${(sub || "") === k ? "on" : ""}" role="tab" aria-selected="${(sub || "") === k}" href="#/tekrar${k ? "/" + k : ""}">${t}</a>`).join("")}</div><div class="rv"></div></div>`)
  main.append(nav)
  const el = $(".rv", nav)
  if (sub === "sehv") bugs(el)
  else if (sub === "qarisiq") mixed(el)
  else if (sub === "stat") stats(el)
  else cards(el)
}

function queue() {
  const S = settings(), P = progress()
  const d = new Date().toDateString()
  const usedNew = P.newToday.d === d ? P.newToday.n : 0
  const due = dueCards().sort((a, b) => progress().cards[a.id].due - progress().cards[b.id].due)
  const fresh = newCards().slice(0, Math.max(0, S.newPerDay - usedNew))
  return { due, fresh, q: [...due, ...fresh] }
}

function cards(el) {
  const { due, fresh, q } = queue()
  const total = D.cards.length, seen = Object.keys(progress().cards).length
  if (!q.length) {
    el.innerHTML = `<div class="flash"><div class="stat" style="text-align:center;padding:40px 20px"><b>✓ Bu gün üçün hamısı bitdi</b><span>Növbəti kartlar vaxtı çatanda burada görünəcək. Görülən: ${seen}/${total}.</span><p style="margin-top:14px"><button class="btn" data-more>Daha ${settings().newPerDay} yeni kart götür</button></p></div></div>`
    $("[data-more]", el).onclick = () => { const P = progress(), d = new Date().toDateString(); P.newToday = { d, n: (P.newToday.d === d ? P.newToday.n : 0) - settings().newPerDay }; saveProgress(); cards(el) }
    return
  }
  let i = 0
  const c0 = q[0]
  el.innerHTML = `<p class="small muted" style="text-align:center">Təkrar: <b>${due.length}</b> · yeni: <b>${fresh.length}</b> · ümumi görülən: ${seen}/${total}. Klaviatura: <kbd>Space</kbd> çevir, <kbd>1</kbd>–<kbd>4</kbd> qiymət.</p>
  <div class="flash"><div class="flash-card" tabindex="0" role="button" aria-label="Kartı çevir"><div class="flash-face front"><span class="from"></span><div class="fq"></div><p class="small muted" style="margin-top:16px">Cavabı ağlında de, sonra kartı çevir.</p></div><div class="flash-face back"><span class="from"></span><div class="fa"></div></div></div>
  <div class="grades" hidden></div><p class="small muted" data-left style="text-align:center"></p></div>`
  const card = $(".flash-card", el), grades = $(".grades", el)
  const show = () => {
    const c = q[i]
    if (!c) return cards(el)
    card.classList.remove("flip")
    grades.hidden = true
    $$(".from", el).forEach((f) => (f.textContent = `${typeof c.L.no === "number" ? "Dərs " + c.L.no : c.L.no} · ${c.L.title}`))
    $(".fq", el).innerHTML = md(c.q)
    setTimeout(() => ($(".fa", el).innerHTML = md(c.a)), 200)
    const st = progress().cards[c.id]
    const labels = [["Unutdum", 1], ["Çətin", 2], ["Yaxşı", 3], ["Asan", 4]]
    grades.innerHTML = labels.map(([t, g]) => `<button type="button" class="btn" data-g="${g}">${t}<small>${ivlLabel(nextIvl(st, g))}</small></button>`).join("")
    $("[data-left]", el).textContent = `${q.length - i} kart qalıb`
  }
  const flip = () => { card.classList.toggle("flip"); grades.hidden = !card.classList.contains("flip"); if (!grades.hidden) $(".btn[data-g='3']", grades).focus() }
  card.onclick = flip
  const grade = (g) => {
    const c = q[i]
    gradeCard(c.id, g)
    if (g === 1) q.push(c)
    i++
    show()
  }
  grades.onclick = (e) => { const b = e.target.closest("[data-g]"); if (b) grade(+b.dataset.g) }
  const key = (e) => {
    if (!el.isConnected) return document.removeEventListener("keydown", key)
    if (e.target.closest("input,textarea")) return
    if (e.key === " " || e.key === "Enter") { if (e.target === card || e.target === document.body) { e.preventDefault(); flip() } }
    if (!grades.hidden && /^[1-4]$/.test(e.key)) grade(+e.key)
  }
  document.addEventListener("keydown", key)
  show()
}

function bugs(el) {
  const list = [...D.bugs]
  el.innerHTML = `<p class="muted" style="max-width:70ch">Hər sorğuda bir səhv var. Əvvəl özün tap, sonra işlət və ya cavabı aç. Sorğunu redaktə edib düzəldə bilərsən: düzgün variantı yazıb işlət.</p><div class="bugs"></div>`
  const wrap = $(".bugs", el)
  let lid = null
  for (const b of list) {
    if (b.L.id !== lid) { lid = b.L.id; wrap.append(h(`<h3 style="margin:26px 0 4px">Dərs ${b.L.no}: ${esc(b.L.title)}</h3>`)) }
    const w = isWrite(b.sql)
    const c = cell({ sql: b.sql, t: b.q, mut: w, danger: w ? "Bu sorğu bazanı dəyişir. Sadəcə baxmaq üçün Sına düyməsini işlət." : null }, { plan: false })
    const ans = h(`<div class="c-note"><button type="button" class="btn sm ghost" data-ans>Cavabı göstər</button><div data-a hidden style="margin-top:6px">${md(b.a)}</div></div>`)
    $("[data-ans]", ans).onclick = (e) => { $("[data-a]", ans).hidden = false; e.target.remove() }
    c.el.append(ans)
    wrap.append(c.el)
  }
}

function mixed(el) {
  const P = progress()
  const pool = D.exercises.filter((x) => x.kind !== "open")
  const pick = () => {
    const uns = pool.filter((x) => !P.ex[x.key]?.ok)
    const src = uns.length ? uns : pool
    return src[Math.floor(Math.random() * src.length)]
  }
  el.innerHTML = `<p class="muted" style="max-width:70ch">Təsadüfi tapşırıq, istənilən dərsdən. Əvvəlcə <b>hansı alətin</b> lazım olduğunu düşün (WHERE? JOIN? GROUP BY? pəncərə funksiyası?), sonra yaz. Qarışıq məşq ayrı-ayrı bloklarla məşqdən daha yaxşı yadda qalır (interleaving).</p><div class="row" style="display:flex;gap:8px;margin:8px 0 14px"><button type="button" class="btn" data-new>🎲 Başqa tapşırıq</button><span class="small muted" data-src></span></div><div class="mx"></div>`
  const go = () => {
    const x = pick()
    $("[data-src]", el).innerHTML = `Mənbə: <a href="#/${x.L.id}/tapsiriq/${x.id}">Dərs ${x.L.no}, tapşırıq ${x.id}</a>`
    exercise($(".mx", el), x, x.L, null, go)
  }
  $("[data-new]", el).onclick = go
  go()
}

function stats(el) {
  const P = progress()
  const all = Object.values(P.cards)
  const now = Date.now()
  const lvl = { yeni: D.cards.length - all.length, öyrənilir: all.filter((c) => c.ivl < 7).length, möhkəm: all.filter((c) => c.ivl >= 7 && c.ivl < 30).length, "uzunmüddətli": all.filter((c) => c.ivl >= 30).length }
  const week = Array.from({ length: 7 }, (_, d) => all.filter((c) => c.due > now + (d - 1) * 864e5 && c.due <= now + d * 864e5).length)
  week[0] += all.filter((c) => c.due <= now).length
  const max = Math.max(1, ...week)
  el.innerHTML = `<div class="today">${D.lessons.map((L) => { const s = lessonStats(L); return `<div class="stat" style="--c:var(--${L.id})"><b style="color:var(--${L.id})">${s.pct}%</b><span>Dərs ${L.no}: ${s.read}/${s.parts} bölmə, ${s.solved}/${s.ex} tapşırıq</span></div>` }).join("")}</div>
  <h3 style="margin:26px 0 10px">Kartlar</h3><div class="today">${Object.entries(lvl).map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join("")}</div>
  <h3 style="margin:26px 0 10px">Növbəti 7 gündə təkrar</h3>
  <div style="display:flex;gap:10px;align-items:flex-end;height:140px;max-width:560px" role="img" aria-label="Günlər üzrə təkrar sayı: ${week.join(", ")}">${week.map((n, d) => `<div style="flex:1;text-align:center"><div class="small">${n}</div><div style="height:${(n / max) * 100}px;background:var(--k-grp);border-radius:6px 6px 0 0;min-height:2px"></div><div class="tiny muted">${d === 0 ? "bu gün" : "+" + d}</div></div>`).join("")}</div>
  <h3 style="margin:26px 0 10px">SQL ilə öz irəliləyişinə bax</h3>
  <p class="muted" style="max-width:70ch">İrəliləyişin brauzerdəki bazada <code>menim</code> sxemində cədvəl kimi saxlanır. Onu SQL ilə sorğula:</p>`
  el.append(cell({ sql: `-- Hansı dərsdə neçə bölmə oxumuşam?
SELECT d.ad AS ders, COUNT(o.bolme_no) AS oxunan, COUNT(b.bolme_no) AS cemi
FROM kurs.dersler d
JOIN kurs.bolmeler b ON b.ders_no = d.ders_no
LEFT JOIN menim.oxunan o ON o.ders_no = b.ders_no AND o.bolme_no = b.bolme_no
GROUP BY d.ders_no, d.ad
ORDER BY d.ders_no;`, t: "menim.oxunan" }, {}).el)
  el.append(cell({ sql: `-- Ən çox unutduğum kartlar
SELECT sual, unutma, interval_gun, novbeti
FROM menim.kartlar
ORDER BY unutma DESC, interval_gun
LIMIT 10;`, t: "menim.kartlar" }, {}).el)
  el.append(h(`<p class="small" style="margin-top:20px"><button type="button" class="btn sm ghost" data-exp>⇩ İrəliləyişi JSON kimi saxla</button> <label class="btn sm ghost">⇧ JSON-dan bərpa et<input type="file" accept="application/json" data-imp hidden></label> <button type="button" class="btn sm ghost" data-wipe style="color:var(--bad)">İrəliləyişi sıfırla</button></p>`))
  $("[data-exp]", el).onclick = () => {
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([JSON.stringify(progress(), null, 1)], { type: "application/json" }))
    a.download = `canli-sql-irelileyis-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }
  $("[data-imp]", el).onchange = async (e) => {
    try { const { importProgress } = await import("./core.js?v=af922c09"); importProgress(JSON.parse(await e.target.files[0].text())); toast("Bərpa olundu"); stats(el) } catch { toast("Fayl oxunmadı") }
  }
  $("[data-wipe]", el).onclick = async () => {
    if (!confirm("Bütün irəliləyiş (oxunan bölmələr, həllər, kartlar) silinsin? Bu geri qaytarılmır.")) return
    const { resetProgress } = await import("./core.js?v=af922c09")
    resetProgress()
    stats(el)
  }
}

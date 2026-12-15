// Təqdimat rejimi: dərsi slaydlara bölür (hər başlıq yeni slayd). Başqasına öyrədərkən ekranda göstərmək üçün.
import { $, esc, md, h } from "./core.js?v=e9258e93"
import { blockEl } from "./lesson.js?v=e9258e93"

export function teach(L) {
  const slides = []
  slides.push({ L, title: L.title, intro: true })
  for (const p of L.parts) {
    slides.push({ part: p, title: `${L.no}.${p.no} ${p.title}`, cover: true })
    let cur = null
    for (const b of p.blocks) {
      if (b.h || !cur) {
        cur = { part: p, title: b.h || p.title, blocks: [] }
        slides.push(cur)
        if (b.h) continue
      }
      cur.blocks.push(b)
      if ((b.sql !== undefined || b.viz) && cur.blocks.length > 1) {
        // böyük elementləri ayrıca slayda çıxar ki, ekrana sığsın
        const last = cur.blocks.pop()
        cur = { part: p, title: cur.title, blocks: [last], cont: true }
        slides.push(cur)
      }
    }
  }
  slides.push({ title: "Yadda saxla", end: true })
  const root = h(`<div class="teach" role="dialog" aria-modal="true" aria-label="Təqdimat: ${esc(L.title)}" style="--lc:var(--${L.id})">
    <div class="teach-top"><b>Dərs ${L.no}: ${esc(L.title)}</b><span class="small muted" data-pos></span><button class="btn sm ghost" data-x style="margin-left:auto">Çıx (Esc)</button></div>
    <div class="teach-stage"><div class="teach-slide"></div></div>
    <div class="teach-bot"><button class="btn" data-p>← Əvvəlki</button><div class="teach-prog"><i></i></div><button class="btn primary" data-n>Növbəti →</button></div></div>`)
  document.body.append(root)
  document.body.style.overflow = "hidden"
  let i = 0, n = 0, a = 0
  const ctx = { key: () => `teach/${n++}`, anchor: () => `t-${a++}` }
  const draw = () => {
    const s = slides[i]
    const el = $(".teach-slide", root)
    el.innerHTML = ""
    if (s.intro) el.append(h(`<div><p class="kicker" style="font-family:var(--mono);color:var(--lc);font-weight:700">DƏRS ${L.no} · ${esc(L.level)}</p><h2 style="font-size:clamp(2.6rem,6vw,5rem)">${esc(L.title)}</h2><p class="muted" style="font-size:1.4rem;max-width:40ch">${md(L.lead)}</p><ul class="goals" style="margin-top:24px">${L.goals.map((g) => `<li>${md(g)}</li>`).join("")}</ul></div>`))
    else if (s.cover) el.append(h(`<div><p style="font-family:var(--mono);color:var(--lc);font-weight:700;font-size:1.4rem">${L.no}.${s.part.no}</p><h2 style="font-size:clamp(2.6rem,6vw,5rem)">${esc(s.part.title)}</h2><p class="muted">~${s.part.min} dəqiqə</p></div>`))
    else if (s.end) el.append(h(`<div><h2>Yadda saxla</h2><ol class="prose" style="font-size:1.3rem">${L.takeaways.map((t) => `<li>${md(t)}</li>`).join("")}</ol></div>`))
    else {
      el.append(h(`<h2>${md(s.title)}${s.cont ? ' <span class="small muted">(davamı)</span>' : ""}</h2>`))
      const pr = h(`<div class="prose"></div>`)
      s.blocks.forEach((b) => pr.append(blockEl(b, ctx)))
      el.append(pr)
    }
    $("[data-pos]", root).textContent = `${i + 1} / ${slides.length}`
    $(".teach-prog i", root).style.width = ((i + 1) / slides.length) * 100 + "%"
    $(".teach-stage", root).scrollTop = 0
  }
  const close = () => { root.remove(); document.body.style.overflow = ""; document.removeEventListener("keydown", key) }
  const go = (d) => { i = Math.max(0, Math.min(slides.length - 1, i + d)); draw() }
  const key = (e) => {
    if (e.target.closest("textarea,input")) return
    if (e.key === "Escape") close()
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(1) }
    if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1) }
  }
  document.addEventListener("keydown", key)
  $("[data-x]", root).onclick = close
  $("[data-p]", root).onclick = () => go(-1)
  $("[data-n]", root).onclick = () => go(1)
  draw()
  $("[data-n]", root).focus()
}

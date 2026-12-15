// Təqdimat rejimi: dərsi (və ya AI / Arayış / Niyə səhifəsini) slaydlara bölür, hər başlıq yeni slayd.
// Kənar menyu və yuxarı panel gizlənir: yalnız məzmun qalır. Həm rahat oxumaq, həm başqasına göstərmək üçün.
import { $, esc, md, h, progress, saveProgress, toast, stickyScroll } from "./core.js?v=af922c09"
import { blockEl } from "./lesson.js?v=af922c09"

// Səhifədə hazırda oxunan bölmə (ekranın yuxarı üçdə birindən keçən sonuncu .part)
export function visiblePart() {
  let cur = null
  for (const s of document.querySelectorAll("#main .part[id]")) if (s.getBoundingClientRect().top < innerHeight * 0.35) cur = s.id
  return cur
}

export function teach(L, { base = L.id, start = null } = {}) {
  if (document.querySelector(".teach")) return
  const lesson = typeof L.no === "number"
  const num = (p, i) => (lesson ? `${L.no}.${p.no}` : String(i + 1))
  const slides = []
  slides.push({ title: L.title, intro: true })
  L.parts.forEach((p, pi) => {
    slides.push({ part: p, pi, title: `${num(p, pi)} ${p.title}`, cover: true })
    let cur = null
    for (const b of p.blocks) {
      if (b.h || !cur) {
        cur = { part: p, pi, title: b.h || p.title, blocks: [] }
        slides.push(cur)
        if (b.h) continue
      }
      cur.blocks.push(b)
      if ((b.sql !== undefined || b.viz || b.cmp) && cur.blocks.length > 1) {
        // böyük elementləri ayrıca slayda çıxar ki, ekrana sığsın
        const last = cur.blocks.pop()
        cur = { part: p, pi, title: cur.title, blocks: [last], cont: true }
        slides.push(cur)
      }
    }
    slides[slides.length - 1].partEnd = true
  })
  if (L.takeaways?.length) slides.push({ title: "Yadda saxla", end: true })

  const opts = [`<option value="0">Giriş</option>`]
    .concat(L.parts.map((p, pi) => `<option value="${slides.findIndex((s) => s.cover && s.pi === pi)}">${esc(num(p, pi))} ${esc(p.title)}</option>`))
    .concat(L.takeaways?.length ? [`<option value="${slides.length - 1}">Yadda saxla</option>`] : [])
  const root = h(`<div class="teach" role="dialog" aria-modal="true" aria-label="Təqdimat: ${esc(L.title)}" style="--lc:${lesson ? `var(--${L.id})` : L.color || "var(--ai)"}">
    <div class="teach-top">
      <b class="teach-name">${lesson ? `Dərs ${L.no}: ` : ""}${esc(L.title)}</b>
      <label class="sr-only" for="teachSec">Bölməyə keç</label>
      <select id="teachSec" class="teach-sec">${opts.join("")}</select>
      <span class="small muted teach-pos" data-pos></span>
      <span class="small muted teach-keys"><kbd>←</kbd> <kbd>→</kbd> keç · <kbd>Esc</kbd> çıx</span>
      <button class="btn sm ghost" data-x>Çıx</button>
    </div>
    <div class="teach-stage"><div class="teach-slide"></div></div>
    <div class="teach-bot"><button class="btn" data-p>← Əvvəlki</button><div class="teach-prog"><i></i></div><button class="btn primary" data-n>Növbəti →</button></div></div>`)
  document.body.append(root)
  document.body.style.overflow = "hidden"

  let i = 0, n = 0, a = 0
  if (start) {
    const pi = L.parts.findIndex((p) => p.id === start)
    if (pi >= 0) i = slides.findIndex((s) => s.cover && s.pi === pi)
    else if (start === "yekun" && L.takeaways?.length) i = slides.length - 1
  }
  const ctx = { key: () => `teach/${n++}`, anchor: () => `t-${a++}` }

  const readBtn = (p) => {
    const k = `${L.id}/${p.id}`
    const on = () => !!progress().read[k]
    const btn = h(`<button type="button" class="btn ${on() ? "" : "primary"}" data-read>${on() ? "✓ Oxunub" : "Bölməni bitirdim ✓"}</button>`)
    btn.onclick = () => {
      const P = progress()
      if (P.read[k]) delete P.read[k]
      else P.read[k] = Date.now()
      saveProgress()
      // slayddakı və arxadakı səhifədəki düymələri eyni vəziyyətə gətir
      for (const b of [btn, document.querySelector(`#main #${p.id} [data-read]`)]) {
        if (!b) continue
        b.textContent = on() ? "✓ Oxunub" : "Bölməni bitirdim ✓"
        b.classList.toggle("primary", !on())
      }
      document.querySelector(`#main .rail a[href$="/${p.id}"]`)?.classList.toggle("read", on())
      if (on()) toast(`${L.no}.${p.no} oxundu ✓`)
    }
    return h(`<div class="part-end" style="margin-top:26px"></div>`).appendChild(btn).parentElement
  }

  const draw = () => {
    const s = slides[i]
    const el = $(".teach-slide", root)
    el.innerHTML = ""
    if (s.intro)
      el.append(h(`<div><p class="teach-kick">${lesson ? `DƏRS ${L.no} · ${esc(L.level)}` : esc(L.kicker || "Bələdçi")}</p><h2 class="teach-big">${esc(L.title)}</h2>${L.lead ? `<p class="muted teach-lead">${md(L.lead)}</p>` : ""}${L.goals?.length ? `<ul class="goals" style="margin-top:24px">${L.goals.map((g) => `<li>${md(g)}</li>`).join("")}</ul>` : ""}</div>`))
    else if (s.cover)
      el.append(h(`<div><p class="teach-kick" style="font-size:1.4rem">${esc(num(s.part, s.pi))}</p><h2 class="teach-big">${esc(s.part.title)}</h2>${s.part.min ? `<p class="muted">~${s.part.min} dəqiqə</p>` : ""}</div>`))
    else if (s.end) el.append(h(`<div><h2>Yadda saxla</h2><ol class="prose" style="font-size:1.3rem">${L.takeaways.map((t) => `<li>${md(t)}</li>`).join("")}</ol></div>`))
    else {
      el.append(h(`<h2>${md(s.title)}${s.cont ? ' <span class="small muted">(davamı)</span>' : ""}</h2>`))
      const pr = h(`<div class="prose"></div>`)
      s.blocks.forEach((b) => pr.append(blockEl(b, ctx)))
      if (s.partEnd && lesson) pr.append(readBtn(s.part))
      el.append(pr)
    }
    $("[data-pos]", root).textContent = `${i + 1} / ${slides.length}`
    $(".teach-prog i", root).style.width = ((i + 1) / slides.length) * 100 + "%"
    $(".teach-sec", root).value = String(s.end ? slides.length - 1 : s.part ? slides.findIndex((x) => x.cover && x.pi === s.pi) : 0)
    $("[data-p]", root).disabled = i === 0
    $("[data-n]", root).disabled = i === slides.length - 1
    $(".teach-stage", root).scrollTop = 0
  }

  // çıxanda səhifə slaydda olduğun bölməyə sürüşür: oxumağa oradan davam edirsən
  const close = (follow = true) => {
    const s = slides[i]
    root.remove()
    document.body.style.overflow = ""
    document.removeEventListener("keydown", key)
    removeEventListener("hashchange", onHash)
    if (follow) {
      const id = s.end ? "yekun" : s.part?.id
      if (id && document.getElementById(id)) stickyScroll(id, 1500)
      else if (!id) window.scrollTo(0, 0)
    }
    document.querySelector("#teachBtn")?.focus({ preventScroll: true })
  }
  const onHash = () => close(false) // slayddakı linkə klik: yeni səhifəyə keç
  const go = (d) => { i = Math.max(0, Math.min(slides.length - 1, i + d)); draw() }
  const key = (e) => {
    if (e.target.closest?.("textarea,input,select")) return
    if (e.key === "Escape") close()
    if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !e.target.closest?.("button"))) { e.preventDefault(); go(1) }
    if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1) }
    if (e.key === "Home") { e.preventDefault(); i = 0; draw() }
    if (e.key === "End") { e.preventDefault(); i = slides.length - 1; draw() }
  }
  document.addEventListener("keydown", key)
  addEventListener("hashchange", onHash)
  $("[data-x]", root).onclick = () => close()
  $("[data-p]", root).onclick = () => go(-1)
  $("[data-n]", root).onclick = () => go(1)
  $(".teach-sec", root).onchange = (e) => { i = +e.target.value; draw(); $("[data-n]", root).focus() }
  draw()
  $("[data-n]", root).focus()
}

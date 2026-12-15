// Giriş (parol), bazanın yüklənməsi, marşrutlaşdırma, axtarış, ayarlar
import { $, $$, esc, md, plain, h, D, setData, applySettings, settings, setSetting, dueCards, onProgress, toast } from "./core.js?v=af922c09"
import * as DB from "./db.js?v=af922c09"

applySettings()
// PostgreSQL-i parol yazılarkən yükləməyə başla
const engine = DB.bootEngine()
DB.onDb((s) => {
  const g = $("#gateDb")
  if (g) {
    const dot = $(".dot", g)
    if (s.err) { dot.className = "dot bad"; g.lastChild.textContent = "PostgreSQL yüklənmədi: " + (s.err.message || s.err) }
    else if (s.booted) { dot.className = "dot ok"; g.lastChild.textContent = `PostgreSQL ${s.version.split(" ")[0]} hazırdır` }
  }
  const p = $("#dbPill")
  if (p) {
    $(".dot", p).className = "dot " + (s.err ? "bad" : !s.ready ? "" : s.inTx ? "chg" : s.changed ? "chg" : "ok")
    $(".dbtxt", p).textContent = s.err ? "xəta" : !s.ready ? "yüklənir…" : s.inTx === "open" ? "tranzaksiya açıq" : s.inTx === "failed" ? "tranzaksiya xətada" : s.changed ? "dəyişdirilib" : `PostgreSQL ${s.version.split(" ")[0]}`
    p.title = s.changed ? "Baza dəyişdirilib. Klik: sıfırla" : "Brauzerdəki PostgreSQL (PGlite)"
  }
  const v = $("#pgv")
  if (v && s.version) v.textContent = s.version.split(" ")[0]
})

// ---------- şifrə ----------
const STORE = "canliSqlKey"
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const cfg = JSON.parse($("#cfg").textContent)
const payload = JSON.parse($("#payload").textContent)
async function deriveKey(pw) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: fromB64(cfg.salt), iterations: cfg.iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, true, ["decrypt"])
}
async function decrypt(key) {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(payload.iv) }, key, fromB64(payload.ct))
  return JSON.parse(new TextDecoder().decode(pt))
}
async function tryStoredKey() {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE) || "null")
    if (!s || s.salt !== cfg.salt) return null
    return await decrypt(await crypto.subtle.importKey("raw", fromB64(s.k), "AES-GCM", false, ["decrypt"]))
  } catch { return null }
}
async function boot() {
  const gate = $("#gate"), err = $("#gateErr")
  if (!window.crypto || !crypto.subtle) {
    gate.hidden = false
    err.textContent = "Bu brauzer səhifəni aça bilmir (HTTPS lazımdır)."
    $("#gateBtn").disabled = true
    return
  }
  const data = await tryStoredKey()
  if (data) return start(data)
  gate.hidden = false
  $("#pw").focus()
  $("#gateForm").addEventListener("submit", async (e) => {
    e.preventDefault()
    const pw = $("#pw").value
    if (!pw) return
    const btn = $("#gateBtn")
    btn.disabled = true
    btn.textContent = "Yoxlanır…"
    err.textContent = ""
    try {
      const key = await deriveKey(pw)
      const result = await decrypt(key)
      try { sessionStorage.setItem(STORE, JSON.stringify({ salt: cfg.salt, k: toB64(await crypto.subtle.exportKey("raw", key)) })) } catch {}
      start(result)
    } catch {
      err.textContent = "0 rows returned: parol səhvdir. Yenidən yoxla."
      btn.disabled = false
      btn.innerHTML = 'Daxil ol <span aria-hidden="true">↵</span>'
      $("#pw").select()
    }
  })
}

// ---------- tətbiq ----------
function start(data) {
  setData(data)
  DB.initData(data.extra.initSql).catch((e) => toast("Baza başlamadı: " + e.message, 8000))
  $("#gate").hidden = true
  $("#app").hidden = false
  chrome()
  window.addEventListener("hashchange", route)
  route()
}

// ---------- təqdimat rejimi: hansı səhifələrdə var ----------
function teachTarget() {
  const [top, sub] = location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean)
  if (D.byId[top] && sub !== "tapsiriq") return { doc: D.byId[top], base: top }
  const docs = { ai: D.extra.ai, arayis: D.extra.ref, niye: D.extra.why }
  if (docs[top] && sub !== "spargalka") return { doc: docs[top], base: top }
  return null
}
async function openTeach() {
  const t = teachTarget()
  if (!t || document.querySelector(".teach")) return
  const T = await import("./teach.js?v=af922c09")
  T.teach(t.doc, { base: t.base, start: T.visiblePart() })
}

let lastRoute = ""
async function route() {
  const raw = location.hash.replace(/^#\/?/, "")
  const [path, qs] = raw.split("?")
  const seg = path.split("/").filter(Boolean).map(decodeURIComponent)
  const main = $("#main")
  const top = seg[0] || ""
  $("#teachBtn").hidden = !teachTarget()
  // eyni dərs daxilində bölməyə keçid: səhifəni yenidən çəkmə, sadəcə sürüşdür
  if (D.byId[top] && lastRoute.split("/")[0] === top && seg[1] && seg[1] !== "tapsiriq" && !lastRoute.includes("tapsiriq") && document.getElementById(seg[1])) {
    document.getElementById(seg[1]).scrollIntoView({ behavior: settings().motion === "off" ? "auto" : "smooth" })
    lastRoute = path
    return
  }
  lastRoute = path
  $$(".nav a, .tb-right a").forEach((a) => (a.dataset.nav === top ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")))
  const titles = { "": "Canlı SQL", lab: "Laboratoriya", tekrar: "Təkrar", baza: "Baza", ai: "SQL və AI", arayis: "Arayış", konsol: "Konsol", niye: "Niyə belə?" }
  document.title = top ? (D.byId[top] ? `Dərs ${D.byId[top].no}: ${D.byId[top].title}` : titles[top] || "Tapılmadı") + " · Canlı SQL" : "Canlı SQL"
  try {
    if (!top) (await import("./pages.js?v=af922c09")).renderHome(main)
    else if (D.byId[top]) {
      if (seg[1] === "tapsiriq") (await import("./exercises.js?v=af922c09")).renderExercises(main, D.byId[top], seg[2])
      else (await import("./lesson.js?v=af922c09")).renderLesson(main, D.byId[top], seg[1])
    } else if (top === "lab") (await import("./pages.js?v=af922c09")).renderLab(main, seg[1])
    else if (top === "tekrar") (await import("./review.js?v=af922c09")).renderReview(main, seg[1])
    else if (top === "baza") (await import("./pages.js?v=af922c09")).renderBase(main, seg[1])
    else if (top === "konsol") (await import("./pages.js?v=af922c09")).renderConsole(main, new URLSearchParams(qs || "").get("q"))
    else if (top === "ai" && D.extra.ai) (await import("./pages.js?v=af922c09")).renderDoc(main, D.extra.ai, seg[1], "ai")
    else if (top === "arayis" && seg[1] === "spargalka") (await import("./pages.js?v=af922c09")).renderSheet(main)
    else if (top === "arayis" && D.extra.ref) (await import("./pages.js?v=af922c09")).renderDoc(main, D.extra.ref, seg[1], "arayis")
    else if (top === "niye" && D.extra.why) (await import("./pages.js?v=af922c09")).renderDoc(main, D.extra.why, seg[1], "niye")
    else main.innerHTML = `<div class="wrap page-h"><h1>404</h1><p>Bu səhifə yoxdur. <a href="#/">Ana səhifəyə qayıt</a></p></div>`
  } catch (e) {
    console.error(e)
    main.innerHTML = `<div class="wrap page-h"><h1>Xəta</h1><p>${esc(e.message)}</p></div>`
  }
  if (!seg[1] || seg[1] === "tapsiriq") window.scrollTo(0, 0)
  if (document.activeElement === document.body || !main.contains(document.activeElement)) main.focus({ preventScroll: true })
}

function chrome() {
  const badge = () => {
    const n = dueCards().length
    const b = $("#dueBadge")
    b.hidden = !n
    b.textContent = n
  }
  badge()
  onProgress(badge)
  setInterval(badge, 60000)
  $("#dbPill").onclick = async () => {
    if (!DB.state.ready) return
    if (DB.state.changed || DB.state.inTx) {
      if (!confirm("Baza dəyişdirilib (və ya tranzaksiya açıqdır). İlkin vəziyyətə qaytarılsın?")) return
      await DB.reset()
      toast("Baza ilkin vəziyyətə qaytarıldı")
    } else toast(`Brauzerdə PostgreSQL ${DB.state.version.split(" ")[0]} işləyir (PGlite, WASM). Baza dəyişməyib.`, 4000)
  }
  // dialoqlar
  $$("dialog [data-close]").forEach((b) => (b.onclick = () => b.closest("dialog").close()))
  $$("dialog").forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close() }))
  $("#searchBtn").onclick = openSearch
  $("#setBtn").onclick = openSettings
  $("#teachBtn").onclick = openTeach
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch() }
    if (e.target.closest?.("input,textarea,select,dialog") || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === "/") { e.preventDefault(); openSearch() }
    if (e.key.toLowerCase() === "t") {
      openTeach()
    }
  })
}

// ---------- axtarış ----------
let IDX = null
const low = (s) => String(s).toLocaleLowerCase("az").replace(/i̇/g, "i")
function buildIndex() {
  const ix = []
  const add = (t, s, href, body = "") => ix.push({ t, s, href, k: low(t + " " + s + " " + body) })
  for (const L of D.lessons) {
    add(`Dərs ${L.no}: ${L.title}`, L.lead, `#/${L.id}`)
    for (const p of L.parts) {
      add(`${L.no}.${p.no} ${p.title}`, `Dərs ${L.no}`, `#/${L.id}/${p.id}`)
      let a = 0
      for (const b of p.blocks) {
        if (b.h) add(plain(b.h), `${L.no}.${p.no} ${p.title}`, `#/${L.id}/${p.id}-${a++}`)
        else if (b.sql !== undefined && b.t) add(b.t, `SQL · ${L.no}.${p.no} ${p.title}`, `#/${L.id}/${p.id}`, b.sql)
        else if (b.box) add(plain(b.t || ""), `${L.no}.${p.no} · ${plain(Array.isArray(b.p) ? b.p[0] : b.p).slice(0, 80)}`, `#/${L.id}/${p.id}`, plain(b.p))
      }
    }
    for (const x of L.exercises || []) add(`Tapşırıq ${x.id}`, x.task, `#/${L.id}/tapsiriq/${x.id}`, x.sol)
  }
  for (const c of D.cards) add(plain(c.q), plain(c.a).slice(0, 110), "#/tekrar")
  for (const [k, doc] of [["ai", D.extra.ai], ["arayis", D.extra.ref], ["niye", D.extra.why]]) if (doc) for (const p of doc.parts) add(p.title, doc.title, `#/${k}/${p.id}`, p.blocks.map((b) => plain(b.p || b.h || b.t || "")).join(" "))
  add("Konsol", "SQL konsolu, psql əmrləri", "#/konsol")
  add("Şparqalka", "Bütün kurs bir səhifədə, çap üçün", "#/arayis/spargalka")
  add("ER diaqramı", "GameVerse cədvəlləri və əlaqələri", "#/baza")
  add("Docker ilə qurulum", "docker compose, psql, mysql", "#/baza/qurulum")
  for (const l of D.extra.labs || []) add(`Lab: ${l.t}`, "Laboratoriya", `#/lab/${l.id}`, l.p || "")
  return ix
}
function openSearch() {
  IDX ??= buildIndex()
  const dlg = $("#searchDlg"), inp = $("#searchInput"), list = $("#searchList")
  let sel = 0, res = []
  const draw = () => {
    const q = low(inp.value.trim())
    const terms = q.split(/\s+/).filter(Boolean)
    res = !terms.length ? IDX.filter((x) => x.href.split("/").length === 2).slice(0, 12) : IDX.filter((x) => terms.every((t) => x.k.includes(t))).slice(0, 40)
    sel = Math.min(sel, res.length - 1)
    const mark = (s) => { let o = esc(s); for (const t of terms) o = o.replace(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), (m) => `<mark>${m}</mark>`); return o }
    list.innerHTML = res.length ? res.map((r, i) => `<a class="sres" role="option" id="sr${i}" aria-selected="${i === sel}" href="${r.href}"><div class="st">${mark(r.t)}</div><div class="ss">${mark(r.s.slice(0, 140))}</div></a>`).join("") : `<p class="sres muted">Heç nə tapılmadı. Başqa söz yoxla (məs. "join", "null", "pəncərə").</p>`
    inp.setAttribute("aria-activedescendant", res.length ? "sr" + sel : "")
  }
  inp.oninput = () => { sel = 0; draw() }
  inp.onkeydown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(res.length - 1, sel + 1); draw(); $(`#sr${sel}`)?.scrollIntoView({ block: "nearest" }) }
    if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); $(`#sr${sel}`)?.scrollIntoView({ block: "nearest" }) }
    if (e.key === "Enter" && res[sel]) { e.preventDefault(); location.hash = res[sel].href; dlg.close() }
  }
  list.onclick = (e) => { if (e.target.closest("a")) dlg.close() }
  inp.value = ""
  draw()
  dlg.showModal()
  inp.focus()
}

// ---------- ayarlar ----------
function openSettings() {
  const S = settings()
  const seg = (k, opts) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${String(S[k]) === String(v)}">${t}</button>`).join("")}</div>`
  $("#setBody").innerHTML = `
    <div class="setrow"><label>Mövzu<small>Avto: sistemin ayarına uyğun</small></label>${seg("theme", [["auto", "Avto"], ["light", "Açıq"], ["dark", "Tünd"]])}</div>
    <div class="setrow"><label>Şrift ölçüsü<small>${S.fs}px</small></label>${seg("fs", [[15, "A−"], [17, "A"], [19, "A+"], [21, "A++"]])}</div>
    <div class="setrow"><label>Sətir aralığı</label>${seg("lh", [[1.5, "Sıx"], [1.6, "Normal"], [1.85, "Geniş"]])}</div>
    <div class="setrow"><label>Disleksiya rejimi<small>hərf və söz aralığı artır, sətirlər qısalır</small></label>${seg("dys", [[false, "Söndür"], [true, "Yandır"]])}</div>
    <div class="setrow"><label>Yüksək kontrast</label>${seg("contrast", [[false, "Söndür"], [true, "Yandır"]])}</div>
    <div class="setrow"><label>Animasiya<small>"Az": hərəkət minimuma enir</small></label>${seg("motion", [["auto", "Avto"], ["off", "Az"]])}</div>
    <div class="setrow"><label>Gündə yeni kart</label>${seg("newPerDay", [[5, "5"], [10, "10"], [15, "15"], [25, "25"]])}</div>
    <p class="small muted" style="margin:12px 0 0">Şrift: Atkinson Hyperlegible Next və Mono (Braille İnstitutu): oxşar hərfləri (I l 1, O 0) bir-birindən aydın ayırmaq üçün hazırlanıb.</p>`
  $("#setBody").onclick = (e) => {
    const b = e.target.closest("[data-k]")
    if (!b) return
    let v = b.dataset.v
    if (v === "true" || v === "false") v = v === "true"
    else if (!isNaN(+v)) v = +v
    setSetting(b.dataset.k, v)
    openSettings()
  }
  if (!$("#setDlg").open) $("#setDlg").showModal()
}

boot()

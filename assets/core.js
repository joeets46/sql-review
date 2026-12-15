// Ümumi köməkçilər, məlumat, irəliləyiş (localStorage), ayarlar
export const $ = (s, r = document) => r.querySelector(s)
export const $$ = (s, r = document) => [...r.querySelectorAll(s)]
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

// Mətn işarələri: `kod`, **qalın**, *kursiv*, [mətn](#/yol)
export function md(s) {
  const codes = []
  let t = String(s ?? "").replace(/`([^`]+)`/g, (_, c) => (codes.push(c), `\u0000${codes.length - 1}\u0000`))
  t = esc(t)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/(^|\s)\*(\S(?:[^*]*?\S)?)\*(?=[\s.,;:!?)]|$)/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((#[^)\s]+|https?:\/\/[^)\s]+)\)/g, (_, a, u) => `<a href="${u}"${u.startsWith("http") ? ' target="_blank" rel="noopener noreferrer"' : ""}>${a}</a>`)
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`)
}
export const plain = (s) => String(s ?? "").replace(/`|\*\*/g, "").replace(/(^|\s)\*(\S(?:[^*]*?\S)?)\*/g, "$1$2").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
export function h(html) {
  const t = document.createElement("template")
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const reduced = () => document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches

let toastT = 0
export function toast(msg, ms = 2600) {
  const t = $("#toast")
  t.textContent = msg
  t.classList.add("show")
  clearTimeout(toastT)
  toastT = setTimeout(() => t.classList.remove("show"), ms)
}

// ---------- məlumat ----------
export const D = { lessons: [], byId: {}, extra: {}, cards: [], bugs: [], exercises: [] }
export function setData(data) {
  D.lessons = data.lessons
  D.extra = data.extra
  D.byId = {}
  D.cards = []
  D.bugs = []
  D.exercises = []
  for (const L of D.lessons) {
    D.byId[L.id] = L
    L.parts.forEach((p, i) => ((p.no = i + 1), (p.lesson = L)))
    ;(L.cards || []).forEach(([q, a], i) => D.cards.push({ id: `${L.id}:${i}`, q, a, L }))
    ;(L.bugs || []).forEach((b, i) => D.bugs.push({ ...b, id: `${L.id}:b${i}`, L }))
    ;(L.exercises || []).forEach((x) => ((x.L = L), (x.key = `${L.id}/${x.id}`), D.exercises.push(x)))
  }
  for (const [q, a] of D.extra.aiCards || []) D.cards.push({ id: `ai:${D.cards.length}`, q, a, L: { id: "ai", no: "AI", title: "SQL və AI" } })
}

// ---------- irəliləyiş ----------
const PKEY = "cs.progress.v1"
const blank = () => ({ read: {}, ex: {}, cards: {}, pred: {}, quiz: {}, last: null, newToday: { d: "", n: 0 } })
let P = load()
function load() {
  try { return Object.assign(blank(), JSON.parse(localStorage.getItem(PKEY) || "null") || {}) } catch { return blank() }
}
const listeners = new Set()
export const onProgress = (f) => listeners.add(f)
let saveT = 0
export function saveProgress() {
  clearTimeout(saveT)
  saveT = setTimeout(() => {
    try { localStorage.setItem(PKEY, JSON.stringify(P)) } catch {}
    listeners.forEach((f) => f())
  }, 150)
}
export const progress = () => P
export function resetProgress() {
  P = blank()
  try { localStorage.removeItem(PKEY) } catch {}
  listeners.forEach((f) => f())
}
export function importProgress(o) {
  P = Object.assign(blank(), o)
  saveProgress()
}
export function lessonStats(L) {
  const parts = L.parts.length
  const read = L.parts.filter((p) => P.read[`${L.id}/${p.id}`]).length
  const ex = (L.exercises || []).length
  const solved = (L.exercises || []).filter((x) => P.ex[x.key]?.ok).length
  return { parts, read, ex, solved, pct: Math.round(((read / parts) * 0.6 + (ex ? solved / ex : 1) * 0.4) * 100) }
}

// ---------- aralı təkrar (sadələşdirilmiş SM-2, Anki üslubu) ----------
const DAY = 864e5
export function cardState(id) {
  return P.cards[id] || null
}
export function dueCards(now = Date.now()) {
  return D.cards.filter((c) => P.cards[c.id] && P.cards[c.id].due <= now)
}
export function newCards() {
  return D.cards.filter((c) => !P.cards[c.id])
}
export function nextIvl(st, g) {
  const ivl = st?.ivl || 0, ease = st?.ease || 2.5, reps = st?.reps || 0
  if (g === 1) return 0
  if (g === 2) return Math.max(1, Math.round(ivl * 1.2) || 1)
  if (g === 3) return reps === 0 ? 1 : reps === 1 ? 3 : Math.max(ivl + 1, Math.round(ivl * ease))
  return reps === 0 ? 4 : Math.max(ivl + 2, Math.round(ivl * ease * 1.3))
}
export function gradeCard(id, g) {
  const st = P.cards[id] || { ivl: 0, ease: 2.5, reps: 0, lapses: 0 }
  const ivl = nextIvl(st, g)
  st.ease = Math.max(1.3, Math.min(3.2, st.ease + (g === 1 ? -0.2 : g === 2 ? -0.15 : g === 4 ? 0.15 : 0)))
  if (g === 1) st.lapses = (st.lapses || 0) + 1
  st.reps = g === 1 ? 0 : st.reps + 1
  st.ivl = ivl
  st.due = Date.now() + (ivl === 0 ? 10 * 60e3 : ivl * DAY)
  st.last = Date.now()
  if (!P.cards[id]) {
    const d = new Date().toDateString()
    if (P.newToday.d !== d) P.newToday = { d, n: 0 }
    P.newToday.n++
  }
  P.cards[id] = st
  saveProgress()
}
export const ivlLabel = (d) => (d === 0 ? "10 dəq" : d === 1 ? "1 gün" : d < 30 ? `${d} gün` : `${Math.round(d / 30)} ay`)

// ---------- ayarlar ----------
const SKEY = "cs.settings.v1"
const SDEF = { theme: "auto", fs: 17, lh: 1.6, motion: "auto", dys: false, contrast: false, newPerDay: 15 }
let S = Object.assign({}, SDEF)
try { Object.assign(S, JSON.parse(localStorage.getItem(SKEY) || "{}")) } catch {}
export const settings = () => S
export function setSetting(k, v) {
  S[k] = v
  try { localStorage.setItem(SKEY, JSON.stringify(S)) } catch {}
  applySettings()
}
export function applySettings() {
  const d = document.documentElement
  if (S.theme === "auto") delete d.dataset.theme
  else d.dataset.theme = S.theme
  d.style.setProperty("--fs", S.fs + "px")
  d.style.setProperty("--lh", S.lh)
  if (S.motion === "off") d.dataset.motion = "off"
  else delete d.dataset.motion
  if (S.dys) d.dataset.dys = "1"
  else delete d.dataset.dys
  if (S.contrast) d.dataset.contrast = "1"
  else delete d.dataset.contrast
}

// Dərin keçid: hədəfə sürüşdür və asinxron vizuallar yüklənib səhifəni uzadanda hədəfdə qal
// (istifadəçi özü sürüşdürən kimi izləmə dayanır)
export function stickyScroll(id, ms = 3000) {
  const go = () => document.getElementById(id)?.scrollIntoView()
  requestAnimationFrame(go)
  let stop = false
  const off = () => { stop = true; ro.disconnect(); ["wheel", "touchstart", "keydown", "mousedown"].forEach((e) => removeEventListener(e, off)) }
  const ro = new ResizeObserver(() => { if (!stop) go() })
  ro.observe(document.body)
  ;["wheel", "touchstart", "keydown", "mousedown"].forEach((e) => addEventListener(e, off, { passive: true }))
  setTimeout(off, ms)
}

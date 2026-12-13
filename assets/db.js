// Brauzerdəki PostgreSQL (PGlite): yükləmə, sorğu, sıfırlama, psql əmrləri, xəta tərcüməçisi, meta cədvəllər
import { D, progress, onProgress } from "./core.js?v=5e097506"
import { statements, stripComments } from "./sqlhl.js?v=5e097506"

let mod = null
let db = null
let booting = null
let initSql = ""
let parsers = {}
export const state = { ready: false, booted: false, changed: false, inTx: false, version: "", err: null }
const subs = new Set()
export const onDb = (f) => (subs.add(f), () => subs.delete(f))
const emit = () => subs.forEach((f) => f(state))

// Parol yazılarkən WASM artıq yüklənsin
export function bootEngine() {
  booting ??= (async () => {
    mod = await import("./pglite/index.js")
    const vec = await import("./pglite-pgvector/index.js")
    const T = mod.types
    const raw = (v) => v
    parsers = { [T.DATE]: raw, [T.TIMESTAMP]: raw, [T.TIMESTAMPTZ]: raw, [T.TIME]: raw, [T.INTERVAL]: raw }
    db = await mod.PGlite.create({ extensions: { vector: vec.vector }, parsers })
    state.version = (await db.query("SHOW server_version")).rows[0].server_version
    state.booted = true
    emit()
    return db
  })().catch((e) => {
    state.err = e
    emit()
    throw e
  })
  return booting
}
let readyP = null
export function initData(sql) {
  initSql = sql
  readyP ??= (async () => {
    await bootEngine()
    await db.exec(initSql)
    await db.exec("CREATE EXTENSION IF NOT EXISTS vector")
    await setupMeta()
    state.ready = true
    emit()
  })()
  return readyP
}
export const ready = () => readyP || Promise.reject(new Error("Baza hələ başlamayıb"))

const WRITE = /^(INSERT|UPDATE|DELETE|MERGE|CREATE|DROP|ALTER|TRUNCATE|COPY|GRANT|REVOKE|COMMENT|BEGIN|START|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE|SET|RESET|DO|CALL|VACUUM|REINDEX|CLUSTER|LOCK|PREPARE|DEALLOCATE)\b/i
export function isWrite(sql) {
  return statements(sql).some((s) => {
    const t = stripComments(s).trim()
    if (/^WITH\b/i.test(t)) return /\b(INSERT|UPDATE|DELETE|MERGE)\b/i.test(t)
    if (/^EXPLAIN\b/i.test(t)) return /\bANALYZE\b/i.test(t) && /\b(INSERT|UPDATE|DELETE|MERGE)\b/i.test(t)
    return WRITE.test(t)
  })
}

async function txStatus() {
  try {
    const r = await db.query("SELECT now() <> statement_timestamp() AS t")
    state.inTx = r.rows[0].t ? "open" : false
  } catch {
    state.inTx = "failed"
  }
}

// Sorğunu işlət. Nəticə: { results: [{fields, rows, affected, cmd}], ms }
export async function run(sql, opt = {}) {
  await ready()
  const t0 = performance.now()
  const trimmed = stripComments(sql).trim()
  if (/^\\/.test(trimmed)) {
    const results = await meta(trimmed)
    return { results, ms: performance.now() - t0, meta: true }
  }
  try {
    const res = await db.exec(sql, { rowMode: "array" })
    const stmts = statements(sql)
    const results = res.map((r, i) => ({
      fields: r.fields.map((f) => ({ name: f.name, type: f.dataTypeID })),
      rows: r.rows,
      affected: r.affectedRows || 0,
      cmd: (stripComments(stmts[i] || "").trim().match(/^\w+/) || [""])[0].toUpperCase(),
    }))
    if (!opt.silent && isWrite(sql)) {
      state.changed = true
    }
    return { results, ms: performance.now() - t0 }
  } finally {
    if (!opt.silent) {
      await txStatus()
      emit()
    }
  }
}
// Daxili sorğular (obyekt sətirləri ilə)
export async function q(sql, params) {
  await ready()
  return (await db.query(sql, params)).rows
}
export async function qa(sql) {
  await ready()
  const res = await db.exec(sql, { rowMode: "array" })
  return res[res.length - 1]
}
export async function rawExec(sql) {
  await ready()
  return db.exec(sql)
}

export async function reset() {
  await ready()
  try { await db.exec("ROLLBACK") } catch {}
  await db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
  await db.exec(initSql)
  await db.exec("CREATE EXTENSION IF NOT EXISTS vector")
  await setupMeta()
  state.changed = false
  state.inTx = false
  emit()
}

export async function explain(sql, analyze = false) {
  const body = stripComments(sql).trim().replace(/;\s*$/, "").replace(/^EXPLAIN\s*(\([^)]*\)|ANALYZE)?\s*/i, "")
  const r = await db.query(`EXPLAIN (FORMAT JSON${analyze ? ", ANALYZE" : ""}) ${body}`)
  return r.rows[0]["QUERY PLAN"][0]
}

// ---------- psql meta-əmrləri ----------
async function meta(cmd) {
  const [c, arg] = cmd.split(/\s+/)
  const one = async (sql, params, note) => {
    const r = await db.query(sql, params || [], { rowMode: "array" })
    return { fields: r.fields.map((f) => ({ name: f.name, type: f.dataTypeID })), rows: r.rows, affected: 0, cmd: c, note }
  }
  if (c === "\\dt" || c === "\\d" && !arg)
    return [await one(`SELECT table_schema AS "Schema", table_name AS "Name", 'table' AS "Type" FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') AND table_type = 'BASE TABLE' ORDER BY 1, 2`, [], "psql-in \\dt əmrinin ekvivalenti")]
  if (c === "\\d" || c === "\\d+") {
    const name = arg.replace(/;$/, "")
    const [schema, table] = name.includes(".") ? name.split(".") : [null, name]
    const cols = await one(
      `SELECT c.column_name AS "Column", c.data_type || COALESCE('(' || c.character_maximum_length || ')', '') AS "Type",
              CASE WHEN c.is_nullable = 'NO' THEN 'not null' ELSE '' END AS "Nullable", COALESCE(c.column_default, '') AS "Default"
       FROM information_schema.columns c WHERE c.table_name = $1 AND ($2::text IS NULL OR c.table_schema = $2) ORDER BY c.ordinal_position`,
      [table, schema],
      `Table "${name}"`,
    )
    if (!cols.rows.length) throw Object.assign(new Error(`Did not find any relation named "${name}".`), { code: "42P01" })
    const idx = await one(`SELECT indexname AS "Index", indexdef AS "Definition" FROM pg_indexes WHERE tablename = $1 ORDER BY 1`, [table], "İndekslər")
    const fks = await one(
      `SELECT conname AS "Constraint", pg_get_constraintdef(oid) AS "Definition" FROM pg_constraint WHERE conrelid = to_regclass($1) AND contype IN ('f','u','c') ORDER BY 1`,
      [name],
      "Məhdudiyyətlər (FK, UNIQUE, CHECK)",
    )
    return [cols, idx, fks]
  }
  if (c === "\\di") return [await one(`SELECT schemaname AS "Schema", indexname AS "Name", tablename AS "Table" FROM pg_indexes WHERE schemaname NOT IN ('pg_catalog') ORDER BY 1, 3, 2`)]
  if (c === "\\dn") return [await one(`SELECT nspname AS "Name" FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema' ORDER BY 1`)]
  if (c === "\\dx") return [await one(`SELECT extname AS "Name", extversion AS "Version" FROM pg_extension ORDER BY 1`)]
  if (c === "\\l") return [await one(`SELECT current_database() AS "Name", 'brauzerdə (PGlite)' AS "Harada"`)]
  if (c === "\\conninfo") return [await one(`SELECT current_database() AS database, current_user AS "user", version() AS version`)]
  if (c === "\\q") return [{ fields: [], rows: [], affected: 0, cmd: c, note: "Burada çıxmağa ehtiyac yoxdur 🙂 Terminalda \\q psql-dən çıxır." }]
  if (c === "\\?" || c === "\\h")
    return [{ fields: [{ name: "Əmr" }, { name: "Nə edir" }], rows: [["\\dt", "cədvəlləri göstər"], ["\\d players", "cədvəlin sütunları, indeksləri, FK-ları"], ["\\di", "indekslər"], ["\\dn", "sxemlər (schema)"], ["\\dx", "genişlənmələr (extension), məs. vector"], ["\\conninfo", "qoşulma məlumatı"], ["\\q", "çıxış (terminalda)"]], affected: 0, cmd: c, note: "Bu sayt psql-in əsas əmrlərini təqlid edir" }]
  throw Object.assign(new Error(`invalid command ${c}`), { code: "psql" })
}

// ---------- xəta tərcüməçisi ----------
export function explainError(e, sql = "") {
  const m = e.message || String(e)
  const code = e.code || ""
  const r = { msg: m, code, az: "", hint: "", pos: e.position ? +e.position : null }
  const q1 = (m.match(/"([^"]+)"/) || [])[1]
  const has = (re) => re.test(sql)
  switch (code) {
    case "42703":
      r.az = `**${q1}** adlı sütun tapılmadı.`
      if (/^[A-Z]{2}$/.test(q1 || "") || has(new RegExp(`"${q1}"`))) r.hint = `PostgreSQL-də cüt dırnaq **ad** (sütun/cədvəl) üçündür. Mətn dəyərini tək dırnaqda yaz: '${q1}'.`
      else if (q1 && /^[a-z]+$/.test(q1) && /\b(free|premium|vip|active|completed|legendary|epic|rare|common|pc|console|mobile)\b/.test(q1)) r.hint = `Bu sütun adı yox, mətn dəyəri kimi görünür. Dırnaqda yaz: '${q1}'.`
      else if (e.hint) r.hint = "Postgres-in təklifi: " + e.hint.replace("Perhaps you meant to reference the column", "bəlkə bu sütunu nəzərdə tutursan:").replace("Perhaps you meant", "bəlkə bunu nəzərdə tutursan:")
      else r.hint = "Adın yazılışını yoxla. Cədvəlin sütunlarını görmək üçün konsolda `\\d cədvəl_adı` yaz. Ləqəb (AS) WHERE-də işləmir: WHERE SELECT-dən **əvvəl** icra olunur."
      break
    case "42P01":
      r.az = `**${q1}** adlı cədvəl (relation) tapılmadı.`
      r.hint = "Adı yoxla (`\\dt` bütün cədvəlləri göstərir). Əgər cədvəli özün silmisənsə, yuxarıdakı **Bazanı sıfırla** düyməsini bas."
      break
    case "42601":
      r.az = q1 ? `Sintaksis xətası: Postgres **${q1}** yaxınlığında sorğunu başa düşmədi.` : "Sintaksis xətası: sorğu yarımçıq və ya səhv yazılıb."
      if (/`/.test(sql)) r.hint = "Backtick (`) MySQL-in ad dırnağıdır. PostgreSQL-də ad üçün cüt dırnaq (\") işlənir, adətən heç dırnaq lazım olmur."
      else if (/end of input/.test(m)) r.hint = "Sorğu yarımçıq bitib: bağlanmayan mötərizə, dırnaq və ya son klauza yoxdur."
      else r.hint = "Ən çox rast gəlinən səbəblər: artıq və ya əskik vergül, bağlanmamış mötərizə/dırnaq, klauzaların səhv sırası (düzgün sıra: SELECT → FROM → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT)."
      break
    case "42803":
      if (/aggregate functions are not allowed in WHERE/.test(m)) {
        r.az = "WHERE-də aqreqat funksiya (COUNT, SUM, AVG…) işlətmək olmaz."
        r.hint = "WHERE qruplaşmadan **əvvəl**, tək-tək sətirlərə tətbiq olunur. Qrup üzrə şərt üçün **HAVING** yaz."
      } else if (/window functions are not allowed/.test(m)) {
        r.az = "Pəncərə funksiyası (ROW_NUMBER, RANK…) WHERE/GROUP BY-da işlənə bilməz."
        r.hint = "WHERE pəncərə funksiyasından əvvəl işləyir. Nömrələməni CTE və ya alt sorğuda et, süzgəci xaricdə yaz: `WITH r AS (…) SELECT * FROM r WHERE rn = 1`."
      } else {
        r.az = `**${q1}** sütunu ya GROUP BY-da olmalıdır, ya da aqreqat funksiyanın içində.`
        r.hint = "GROUP BY-dan sonra hər qrup bir sətrə çevrilir. Qrupda bir neçə fərqli dəyəri ola bilən sütunu birbaşa göstərmək olmaz: onu GROUP BY-a əlavə et və ya COUNT/MAX/STRING_AGG kimi funksiyaya bük."
      }
      break
    case "42883": {
      const fn = (m.match(/function ([\w.]+)\(/) || [])[1]
      r.az = fn ? `**${fn}(…)** funksiyası bu arqument tipləri ilə tapılmadı.` : "Bu operator və ya funksiya bu tiplərlə işləmir."
      const my = { date_format: "PostgreSQL-də `TO_CHAR(tarix, 'YYYY-MM')` və ya `DATE_TRUNC('month', tarix)`", ifnull: "`COALESCE(a, b)`", group_concat: "`STRING_AGG(sütun, ', ')`", curdate: "`CURRENT_DATE`", datediff: "`tarix1 - tarix2`", json_extract: "`data->>'açar'`", json_object: "`JSON_BUILD_OBJECT(...)`", json_arrayagg: "`JSON_AGG(...)`", year: "`EXTRACT(YEAR FROM tarix)`", month: "`EXTRACT(MONTH FROM tarix)`" }
      if (fn && my[fn.toLowerCase()]) r.hint = `Bu MySQL funksiyasıdır. PostgreSQL ekvivalenti: ${my[fn.toLowerCase()]}.`
      else r.hint = "Ad düzdürsə, tip uyğun deyil: məsələn mətni rəqəm kimi işlədirsən. Açıq çevirmə et: `'100'::INT` və ya `CAST(x AS INT)`."
      break
    }
    case "42702":
      r.az = `**${q1}** sütunu bir neçə cədvəldə var, Postgres hansını nəzərdə tutduğunu bilmir.`
      r.hint = `Cədvəl ləqəbi ilə dəqiqləşdir, məs. \`p.${q1}\` və ya \`s.${q1}\`.`
      break
    case "42804":
      if (/recursive query/.test(m)) {
        r.az = "Rekursiv CTE-də başlanğıc hissə ilə rekursiv hissənin sütun tipi fərqlidir."
        r.hint = "Məs. `DATE + INTERVAL` TIMESTAMP qaytarır, başlanğıc isə DATE-dir. Tipi bərabərləşdir: `(dt + INTERVAL '1 day')::date` və ya `dt + 1`."
      } else {
        r.az = "Tip uyğunsuzluğu: ifadənin tipi gözləniləndən fərqlidir."
        r.hint = /must be type boolean/.test(m) ? "WHERE/ON şərti TRUE/FALSE qaytarmalıdır. Məs. `WHERE country_code = 'US' OR 'CA'` səhvdir, düzgün yazılış: `country_code IN ('US','CA')`." : "Lazım olan yerdə açıq çevirmə et: `x::INT`, `x::DATE`, `x::TEXT`."
      }
      break
    case "22P02":
      r.az = "Dəyər lazım olan tipə çevrilə bilmədi" + (q1 ? `: **${q1}**.` : ".")
      r.hint = /boolean/.test(m) ? "Mətni boolean kimi işlətmisən. Çox vaxt səbəb yarımçıq şərtdir: `x = 'US' OR 'CA'` → `x IN ('US','CA')`." : "Rəqəm/tarix gözlənilən yerdə mətn var. Formatı yoxla, məs. tarix üçün 'YYYY-MM-DD'."
      break
    case "22007":
    case "22008":
      r.az = "Tarix/vaxt formatı səhvdir və ya dəyər mümkün deyil."
      r.hint = "Format: 'YYYY-MM-DD' və ya 'YYYY-MM-DD HH:MI:SS'. Məs. '2024-02-30' yoxdur."
      break
    case "22012":
      r.az = "Sıfıra bölmə."
      r.hint = "Bölüncünü yoxla: `x / NULLIF(y, 0)` sıfırı NULL-a çevirir və xətanın qarşısını alır."
      break
    case "21000":
      r.az = "Skalyar alt sorğu (tək dəyər gözlənilən yer) birdən çox sətir qaytardı."
      r.hint = "`=` əvəzinə `IN (...)` işlət, ya da alt sorğunu tək dəyərə endir (aqreqat, `LIMIT 1`)."
      break
    case "23505":
      r.az = "UNIQUE / PRIMARY KEY pozulur: bu dəyər artıq var" + (e.detail ? ` (${e.detail.replace("already exists", "artıq var")})` : "") + "."
      r.hint = "Eyni INSERT-i ikinci dəfə işlətmisən? Ya fərqli dəyər yaz, ya da bazanı sıfırla. Data mühəndisliyində bunun üçün UPSERT (`ON CONFLICT`) var (Dərs 3)."
      break
    case "23503":
      r.az = "Xarici açar (FK) pozulur: istinad olunan sətir yoxdur, ya da bu sətrə başqa cədvəl istinad edir."
      r.hint = (e.detail ? e.detail + " " : "") + "Əvvəl ana cədvəldə sətrin olduğuna əmin ol. Bəlkə əvvəlki hüceyrədə onu silmisən: **Bazanı sıfırla**."
      break
    case "23502":
      r.az = `**${q1}** sütunu NOT NULL-dur, ona dəyər verilməlidir.`
      r.hint = "INSERT-in sütun siyahısına bu sütunu və dəyərini əlavə et."
      break
    case "25P02":
      r.az = "Tranzaksiya əvvəlki xəta səbəbindən dayanıb, növbəti əmrlər qəbul olunmur."
      r.hint = "`ROLLBACK;` yaz və işlət (və ya bazanı sıfırla), sonra yenidən başla."
      break
    case "0A000":
      if (/LIMIT #,#/.test(m)) {
        r.az = "`LIMIT 20, 10` MySQL yazılışıdır, PostgreSQL bunu dəstəkləmir."
        r.hint = "Standart yazılış: `LIMIT 10 OFFSET 20`."
      } else {
        r.az = "Bu imkan PostgreSQL-də (və ya bu kontekstdə) dəstəklənmir."
        r.hint = "Sorğunu başqa formada yaz. MySQL-dən gəlirsə, Arayış səhifəsinə bax."
      }
      break
    case "42P07":
      r.az = `**${q1}** artıq mövcuddur.`
      r.hint = "`CREATE TABLE IF NOT EXISTS …` yaz, ya da əvvəl `DROP TABLE …` et, ya da bazanı sıfırla."
      break
    case "42710":
      r.az = `**${q1}** obyekti (indeks, məhdudiyyət…) artıq mövcuddur.`
      r.hint = "`CREATE INDEX IF NOT EXISTS …` yaz və ya əvvəlcə `DROP INDEX …` et."
      break
    case "42P10":
      if (/ON CONFLICT/.test(m)) {
        r.az = "ON CONFLICT-də göstərilən sütunlar üçün UNIQUE/PK məhdudiyyəti yoxdur."
        r.hint = "UPSERT yalnız unikal açar üzrə işləyir, məs. `daily_player_stats`-da `UNIQUE(player_id, stat_date)` var."
      } else if (/DISTINCT, ORDER BY/.test(m)) {
        r.az = "SELECT DISTINCT olanda ORDER BY-dakı ifadələr SELECT siyahısında da olmalıdır."
        r.hint = "Çeşidlədiyin sütunu SELECT-ə əlavə et."
      } else r.az = "Sütuna istinad düzgün deyil."
      break
    case "42501":
      r.az = "İcazə yoxdur: cari rolun bu əməliyyat üçün hüququ yoxdur."
      r.hint = "Bu, çox vaxt istənilən davranışdır (məs. yalnız oxuya bilən rol). Hüquq vermək üçün: `GRANT SELECT, INSERT ON cədvəl TO rol`."
      break
    case "25006":
      r.az = "Bu tranzaksiya yalnız oxumaq üçündür (READ ONLY): dəyişiklik etmək olmaz."
      r.hint = "`ROLLBACK` et və adi `BEGIN` ilə başla."
      break
    case "22003":
      r.az = "Ədəd tipin sığa biləcəyi aralıqdan kənardadır (overflow)."
      r.hint = "Daha böyük tip işlət (məs. `BIGINT`, `NUMERIC`)."
      break
    case "2201W":
    case "2201X":
      r.az = "LIMIT/OFFSET mənfi ola bilməz."
      break
    case "psql":
      r.az = `Bu psql əmri burada yoxdur: ${m.replace("invalid command ", "")}`
      r.hint = "`\\?` yaz: mövcud əmrlərin siyahısı çıxacaq."
      break
    default:
      r.az = "PostgreSQL xəta qaytardı."
      r.hint = "Mesajı oxu: adətən hansı sözdə və ya sətirdə problem olduğunu deyir."
  }
  return r
}

// ---------- meta cədvəllər: kurs və mənim irəliləyişim ----------
export const lit = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : `'${String(v).replace(/'/g, "''")}'`)
async function setupMeta() {
  const L = D.lessons
  let s = `CREATE SCHEMA IF NOT EXISTS kurs; CREATE SCHEMA IF NOT EXISTS menim;
DROP TABLE IF EXISTS kurs.bolmeler, kurs.tapsiriqlar, kurs.dersler CASCADE;
CREATE TABLE kurs.dersler (ders_no INT PRIMARY KEY, ad TEXT NOT NULL, ingilisce TEXT, seviyye TEXT, deqiqe INT);
CREATE TABLE kurs.bolmeler (ders_no INT REFERENCES kurs.dersler, bolme_no INT, ad TEXT, deqiqe INT, PRIMARY KEY (ders_no, bolme_no));
CREATE TABLE kurs.tapsiriqlar (ders_no INT REFERENCES kurs.dersler, kod TEXT, movzu TEXT, tapsiriq TEXT, PRIMARY KEY (ders_no, kod));
`
  s += `INSERT INTO kurs.dersler VALUES ${L.map((l) => `(${l.no}, ${lit(l.title)}, ${lit(l.en)}, ${lit(l.level)}, ${l.min})`).join(",")};\n`
  s += `INSERT INTO kurs.bolmeler VALUES ${L.flatMap((l) => l.parts.map((p) => `(${l.no}, ${p.no}, ${lit(p.title)}, ${p.min})`)).join(",")};\n`
  const ex = L.flatMap((l) => (l.exercises || []).map((x) => `(${l.no}, ${lit(x.id)}, ${lit(x.sec)}, ${lit(x.task)})`))
  if (ex.length) s += `INSERT INTO kurs.tapsiriqlar VALUES ${ex.join(",")};\n`
  s += `CREATE TABLE IF NOT EXISTS menim.oxunan (ders_no INT, bolme_no INT, bolme TEXT, tarix TIMESTAMPTZ, PRIMARY KEY (ders_no, bolme_no));
CREATE TABLE IF NOT EXISTS menim.helller (ders_no INT, kod TEXT, ugurlu BOOLEAN, cehd INT, tarix TIMESTAMPTZ, PRIMARY KEY (ders_no, kod));
CREATE TABLE IF NOT EXISTS menim.kartlar (kart TEXT PRIMARY KEY, sual TEXT, novbeti DATE, interval_gun INT, tekrar INT, unutma INT);`
  await db.exec(s)
  await syncMine()
}
let syncT = 0
onProgress(() => {
  clearTimeout(syncT)
  syncT = setTimeout(() => state.ready && !state.inTx && syncMine().catch(() => {}), 400)
})
export async function syncMine() {
  const P = progress()
  const L = D.lessons
  const oxu = []
  for (const l of L) for (const p of l.parts) if (P.read[`${l.id}/${p.id}`]) oxu.push(`(${l.no}, ${p.no}, ${lit(p.title)}, to_timestamp(${Math.floor(P.read[`${l.id}/${p.id}`] / 1000)}))`)
  const hel = []
  for (const l of L) for (const x of l.exercises || []) { const e = P.ex[x.key]; if (e) hel.push(`(${l.no}, ${lit(x.id)}, ${!!e.ok}, ${e.tries || 0}, to_timestamp(${Math.floor((e.t || Date.now()) / 1000)}))`) }
  const kart = []
  for (const c of D.cards) { const st = P.cards[c.id]; if (st) kart.push(`(${lit(c.id)}, ${lit(c.q)}, to_timestamp(${Math.floor(st.due / 1000)})::date, ${st.ivl}, ${st.reps}, ${st.lapses || 0})`) }
  let s = "TRUNCATE menim.oxunan, menim.helller, menim.kartlar;"
  if (oxu.length) s += `INSERT INTO menim.oxunan VALUES ${oxu.join(",")};`
  if (hel.length) s += `INSERT INTO menim.helller VALUES ${hel.join(",")};`
  if (kart.length) s += `INSERT INTO menim.kartlar VALUES ${kart.join(",")};`
  await db.exec(s)
}

// tip adları (nəticə başlığında göstərmək üçün)
export const TYPE = { 16: "bool", 20: "bigint", 21: "smallint", 23: "int", 25: "text", 114: "json", 3802: "jsonb", 700: "real", 701: "float8", 1700: "numeric", 1042: "char", 1043: "varchar", 1082: "date", 1083: "time", 1114: "timestamp", 1184: "timestamptz", 1186: "interval", 869: "inet", 2950: "uuid", 19: "name", 26: "oid", 1009: "text[]", 1007: "int[]", 18: "char" }
export const isNumType = (t) => [20, 21, 23, 700, 701, 1700, 26].includes(t)

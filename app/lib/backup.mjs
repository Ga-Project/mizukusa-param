// backup.mjs — 端末内データの JSON バックアップ（書き出し／取り込み）の純粋ロジック。
// localStorage には触らない。検証と正規化だけを行うので node:test で直接テストできる。

import { PARAM_DEFS } from "./water.mjs";

export const APP_ID = "mizukusa-param";
export const STATE_VERSION = 1;

const KNOWN_KEYS = new Set(PARAM_DEFS.map((p) => p.key));

/** 有限数なら数値、そうでなければ null。 */
function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** 既知パラメータだけを残した values を作る。 */
function cleanValues(values) {
  const out = {};
  if (!values || typeof values !== "object") return out;
  for (const [k, v] of Object.entries(values)) {
    if (!KNOWN_KEYS.has(k)) continue;
    const n = num(v);
    if (n !== null) out[k] = n;
  }
  return out;
}

/** ranges を正規化（min<=max を強制はせず、両方数値のときだけ採用）。 */
function cleanRanges(ranges) {
  const out = {};
  if (!ranges || typeof ranges !== "object") return out;
  for (const [k, r] of Object.entries(ranges)) {
    if (!KNOWN_KEYS.has(k) || !r || typeof r !== "object") continue;
    const mn = num(r.min);
    const mx = num(r.max);
    // 逆転レンジ（min > max）は判定・帯描画が破綻するので採用時に正規化する。
    if (mn !== null && mx !== null)
      out[k] = mn > mx ? { min: mx, max: mn } : { min: mn, max: mx };
  }
  return out;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 閏年か（グレゴリオ暦）。 */
function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** その年月の日数。 */
function daysInMonth(y, m) {
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  return m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31;
}

/**
 * "YYYY-MM-DD" が実在する暦日かを判定する。
 * 形だけの検査（正規表現）では 2026-02-31 や 2026-99-99 を通してしまい、
 * そうしたレコードは date 入力で再現・訂正できないまま日付順の並べ替えや
 * 「直近の測定」の選択に混ざる。日・月の実在まで見て弾く。
 */
export function isISODate(s) {
  if (typeof s !== "string" || !DATE_RE.test(s)) return false;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  const d = Number(s.slice(8, 10));
  if (m < 1 || m > 12) return false;
  return d >= 1 && d <= daysInMonth(y, m);
}

/**
 * 取り込みデータを検証・正規化する。壊れた/未知の項目は捨て、決して例外にしない。
 * activeTankId は tanks に実在するときだけ残す（存在しない ID は null にする）。
 * @returns {{ ok:true, data:{tanks,entries,activeTankId} } | { ok:false, error:string }}
 */
export function validateBackup(raw) {
  let obj = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { ok: false, error: "JSONとして読み取れませんでした。" };
    }
  }
  if (!obj || typeof obj !== "object")
    return { ok: false, error: "データ形式が不正です。" };
  if (obj.app && obj.app !== APP_ID) {
    return {
      ok: false,
      error: `別アプリのバックアップです（${String(obj.app)}）。`,
    };
  }
  if (!Array.isArray(obj.tanks) || !Array.isArray(obj.entries)) {
    return { ok: false, error: "tanks / entries が配列ではありません。" };
  }

  const tanks = [];
  const tankIds = new Set();
  for (const t of obj.tanks) {
    if (!t || typeof t !== "object" || typeof t.id !== "string" || t.id === "")
      continue;
    if (tankIds.has(t.id)) continue;
    tankIds.add(t.id);
    tanks.push({
      id: t.id,
      name:
        typeof t.name === "string" && t.name.trim() !== ""
          ? t.name.trim().slice(0, 60)
          : "水槽",
      ranges: cleanRanges(t.ranges),
    });
  }
  if (tanks.length === 0)
    return { ok: false, error: "有効な水槽がありません。" };

  const entries = [];
  for (const e of obj.entries) {
    if (!e || typeof e !== "object") continue;
    if (typeof e.tankId !== "string" || !tankIds.has(e.tankId)) continue;
    if (!isISODate(e.date)) continue;
    const values = cleanValues(e.values);
    if (Object.keys(values).length === 0) continue;
    entries.push({
      id:
        typeof e.id === "string" && e.id !== ""
          ? e.id
          : `${e.tankId}-${e.date}`,
      tankId: e.tankId,
      date: e.date,
      values,
    });
  }

  const activeTankId =
    typeof obj.activeTankId === "string" && tankIds.has(obj.activeTankId)
      ? obj.activeTankId
      : null;

  return { ok: true, data: { tanks, entries, activeTankId } };
}

/** 現在の state からバックアップオブジェクトを作る（exportedAt は呼び出し側が渡す）。 */
export function makeBackup(state, exportedAt) {
  return {
    app: APP_ID,
    version: STATE_VERSION,
    exportedAt: exportedAt || "",
    tanks: state.tanks,
    entries: state.entries,
  };
}

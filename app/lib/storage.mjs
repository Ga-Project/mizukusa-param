// storage.mjs — 端末内保存（localStorage）の薄いラッパ。ブラウザ専用の副作用はここに閉じ込める。
// 検証/正規化は backup.mjs の純関数に委譲する（このファイルは node:test 対象外）。

import { validateBackup, STATE_VERSION } from "./backup.mjs";
import { defaultRanges } from "./water.mjs";

export const STORAGE_KEY = "mizukusa-param:v1";

/** 初回起動時の空 state（水槽1つ・エントリなし）。 */
export function emptyState() {
  const tank = { id: "tank-1", name: "メイン水槽", ranges: defaultRanges() };
  return {
    version: STATE_VERSION,
    tanks: [tank],
    entries: [],
    activeTankId: tank.id,
  };
}

/** localStorage から読む。壊れていれば空 state を返す（例外を投げない）。 */
export function loadState() {
  if (typeof window === "undefined") return emptyState();
  let raw;
  try {
    // window.localStorage はプロパティ参照そのものが SecurityError を投げうる
    // （storage access がブロックされた埋め込み/設定）。参照ごと try の内側に置く。
    const ls = window.localStorage;
    if (!ls) return emptyState();
    raw = ls.getItem(STORAGE_KEY);
  } catch {
    return emptyState();
  }
  if (!raw) return emptyState();
  const res = validateBackup(raw);
  if (!res.ok) return emptyState();
  const { tanks, entries, activeTankId } = res.data;
  // 前回選んでいた水槽を復元する。保存された ID が無い/実在しないときだけ先頭に落とす。
  const active = activeTankId || (tanks[0] ? tanks[0].id : null);
  return { version: STATE_VERSION, tanks, entries, activeTankId: active };
}

/**
 * localStorage へ書く。成功で true、失敗（容量超過/プライベートモード等）で false。
 * 呼び出し側はこの戻り値でユーザーにエラーを提示する（silent failure を避ける）。
 */
export function saveState(state) {
  if (typeof window === "undefined") return false;
  try {
    // loadState と同じ理由でプロパティ参照ごと try の内側に置く（SecurityError 対策）。
    const ls = window.localStorage;
    if (!ls) return false;
    ls.setItem(STORAGE_KEY, JSON.stringify({ app: "mizukusa-param", ...state }));
    return true;
  } catch {
    return false;
  }
}

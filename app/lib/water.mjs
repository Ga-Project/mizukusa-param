// water.mjs — 水草パラメータの純粋ロジック（ブラウザ非依存・node:test で直接検証できる）。
//
// ここには「測定値がレンジ内か／逸脱か」の判定、時系列の整形、逸脱集計、
// 表示フォーマットなど、DOM も localStorage も触らない純関数だけを置く。
// UI（app/components/*.tsx）とテスト（test/*.test.mjs）の両方がこの1ファイルを共有する。

/**
 * パラメータ定義。淡水・水草水槽の一般的な目安レンジを既定値に置く。
 * これはあくまで「よく使われる目安」であり、水草種・生体・CO2添加の有無で適正は変わる。
 * ユーザーは各水槽ごとにレンジを上書きできる（医療・生体への助言ではない）。
 *
 * key      内部キー
 * label    日本語表示名
 * symbol   化学記号など（下付きは sub 配列で表現：{ t:"NO", sub:"3" }）
 * unit     単位（表示用。無単位は ""）
 * min/max  既定の目標レンジ
 * step     入力刻み
 * decimals 表示小数桁
 * hint     入力補助（プレースホルダ）
 */
export const PARAM_DEFS = [
  {
    key: "ph",
    label: "pH",
    symbol: [{ t: "pH" }],
    unit: "",
    min: 6.5,
    max: 7.5,
    step: 0.1,
    decimals: 1,
    hint: "例 6.8",
  },
  {
    key: "kh",
    label: "炭酸塩硬度",
    symbol: [{ t: "KH" }],
    unit: "°dH",
    min: 3,
    max: 6,
    step: 0.5,
    decimals: 1,
    hint: "例 4",
  },
  {
    key: "gh",
    label: "総硬度",
    symbol: [{ t: "GH" }],
    unit: "°dH",
    min: 4,
    max: 8,
    step: 0.5,
    decimals: 1,
    hint: "例 6",
  },
  {
    key: "no3",
    label: "硝酸塩",
    symbol: [{ t: "NO", sub: "3" }],
    unit: "mg/L",
    min: 5,
    max: 25,
    step: 1,
    decimals: 0,
    hint: "例 10",
  },
  {
    key: "po4",
    label: "リン酸塩",
    symbol: [{ t: "PO", sub: "4" }],
    unit: "mg/L",
    min: 0.1,
    max: 1.5,
    step: 0.05,
    decimals: 2,
    hint: "例 0.5",
  },
  {
    key: "temp",
    label: "水温",
    symbol: [{ t: "T" }],
    unit: "°C",
    min: 22,
    max: 26,
    step: 0.5,
    decimals: 1,
    hint: "例 24",
  },
];

/** key → 定義 の索引。 */
export const PARAM_BY_KEY = Object.fromEntries(
  PARAM_DEFS.map((p) => [p.key, p]),
);

/** 既定レンジのマップ（新規水槽の初期値）。 */
export function defaultRanges() {
  const r = {};
  for (const p of PARAM_DEFS) r[p.key] = { min: p.min, max: p.max };
  return r;
}

/**
 * 測定値をレンジに照らして分類する。
 * @returns {"none"|"in"|"low"|"high"} none=未入力/数値でない, in=レンジ内, low=下限未満, high=上限超
 */
export function classify(value, range) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    Number.isNaN(Number(value))
  )
    return "none";
  if (!range || range.min === null || range.max === null) return "in";
  const v = Number(value);
  if (v < range.min) return "low";
  if (v > range.max) return "high";
  return "in";
}

/** 逸脱しているか（low または high）。 */
export function isDeviation(status) {
  return status === "low" || status === "high";
}

/** 水槽の当該 key のレンジを返す（未設定なら既定）。 */
export function rangeFor(tank, key) {
  const r = tank && tank.ranges && tank.ranges[key];
  if (
    r &&
    r.min !== null &&
    r.min !== undefined &&
    r.max !== null &&
    r.max !== undefined
  )
    return r;
  const d = PARAM_BY_KEY[key];
  return d ? { min: d.min, max: d.max } : { min: null, max: null };
}

/**
 * ある水槽・あるパラメータの時系列点列を、日付昇順で返す。
 * 各点 { date, value, status }。value が数値でない測定はスキップする。
 */
export function seriesFor(entries, tankId, key, tank) {
  const range = tank ? rangeFor(tank, key) : null;
  return entries
    .filter(
      (e) =>
        e.tankId === tankId &&
        e.values &&
        e.values[key] !== undefined &&
        e.values[key] !== null &&
        e.values[key] !== "",
    )
    .map((e) => {
      const value = Number(e.values[key]);
      return {
        date: e.date,
        value,
        status: Number.isNaN(value) ? "none" : classify(value, range),
      };
    })
    .filter((p) => p.status !== "none")
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * 水槽全体の逸脱サマリ。直近エントリの各パラメータ状態と、逸脱件数を集計する。
 * @returns { total, deviations, latest: {date, byKey:{key:status}}, byKey:{key:{in,low,high}} }
 */
export function summarize(entries, tank) {
  const tankEntries = entries
    .filter((e) => e.tankId === tank.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const byKey = {};
  for (const p of PARAM_DEFS) byKey[p.key] = { in: 0, low: 0, high: 0 };
  let deviations = 0;
  let measurements = 0;
  for (const e of tankEntries) {
    for (const p of PARAM_DEFS) {
      const st = classify(
        e.values ? e.values[p.key] : null,
        rangeFor(tank, p.key),
      );
      if (st === "none") continue;
      measurements += 1;
      byKey[p.key][st] += 1;
      if (isDeviation(st)) deviations += 1;
    }
  }
  const last = tankEntries[tankEntries.length - 1];
  const latest = last
    ? {
        date: last.date,
        byKey: Object.fromEntries(
          PARAM_DEFS.map((p) => [
            p.key,
            classify(
              last.values ? last.values[p.key] : null,
              rangeFor(tank, p.key),
            ),
          ]),
        ),
      }
    : null;
  return { total: tankEntries.length, measurements, deviations, latest, byKey };
}

/**
 * 数値をパラメータの小数桁で整形（NaN は "—"）。測定値の桁が多いときは3桁まで残し、
 * 丸めた表示がレンジ判定と食い違わないようにする（25.2 を「25」で超過と出さない）。
 */
export function fmt(value, key) {
  const d = PARAM_BY_KEY[key];
  const dec = d ? d.decimals : 2;
  const n = Number(value);
  if (value === null || value === undefined || value === "" || Number.isNaN(n))
    return "—";
  const typed = (String(n).split(".")[1] || "").length;
  return n.toFixed(Math.min(3, Math.max(dec, typed)));
}

/**
 * 測定エントリを upsert する。同一 tankId + date が既にあれば **values をマージ**して返す
 *（丸ごと置換しない＝同じ日に1項目だけ再入力しても他項目を失わない）。無ければ末尾に追加する。
 * 破壊的な副作用は持たず、新しい配列を返す純関数。
 */
export function upsertEntry(entries, entry) {
  const idx = entries.findIndex(
    (e) => e.tankId === entry.tankId && e.date === entry.date,
  );
  if (idx === -1) return [...entries, entry];
  const existing = entries[idx];
  const merged = {
    ...existing,
    id: existing.id,
    values: { ...existing.values, ...entry.values },
  };
  const next = entries.slice();
  next[idx] = merged;
  return next;
}

/** 同一 tankId + date のエントリの values を返す（無ければ null）。フォームの事前読込に使う。 */
export function entryValues(entries, tankId, date) {
  const e = entries.find((en) => en.tankId === tankId && en.date === date);
  return e ? e.values : null;
}

/**
 * 記録フォームの自動読み込み。前に自動で読み込んだ欄を空に戻してから、
 * existing（選んだ日付の記録の values。無ければ null）を流し込む。
 * ユーザーが自分で打った欄は prefilledKeys に含めないことで残る。
 * 次の呼び出しには、戻り値の keys をそのまま prefilledKeys として渡すこと。
 * @returns {{ draft: Record<string,string>, keys: string[], kept: {key:string, saved:number}[] }}
 *   keys=今回自動で埋めた欄 / kept=打ち込み済みで残した欄のうち、この日の記録と値が違うもの
 */
export function prefillDraft(draft, prefilledKeys, existing) {
  const next = { ...draft };
  for (const k of prefilledKeys) next[k] = "";
  const keys = [];
  const kept = [];
  for (const p of PARAM_DEFS) {
    const saved = existing ? existing[p.key] : undefined;
    if (saved === undefined) continue;
    // 打ち込み済みの欄は上書きしない。
    if (!next[p.key]) {
      next[p.key] = String(saved);
      keys.push(p.key);
    } else if (Number(next[p.key]) !== Number(saved)) {
      kept.push({ key: p.key, saved });
    }
  }
  return { draft: next, keys, kept };
}

/** レンジを正規化（min <= max を強制。両方数値のときだけ swap 判定する）。 */
export function normalizeRange(range) {
  if (!range) return range;
  const { min, max } = range;
  if (typeof min === "number" && typeof max === "number" && min > max)
    return { min: max, max: min };
  return range;
}

/** 単純な連番ID（時刻ベース。衝突回避に乱数末尾）。ブラウザ/Nodeどちらでも動く。 */
export function makeId(now, rand) {
  const t = (now || 0).toString(36);
  const r = Math.floor((rand || 0) * 1e6).toString(36);
  return `${t}${r}`;
}

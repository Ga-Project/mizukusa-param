// water.mjs の純粋ロジックの単体テスト（node:test・追加依存なし）。
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classify,
  isDeviation,
  rangeFor,
  seriesFor,
  summarize,
  fmt,
  defaultRanges,
  PARAM_BY_KEY,
  upsertEntry,
  entryValues,
  normalizeRange,
  prefillDraft,
} from "../app/lib/water.mjs";

test("classify: レンジ内/下限/上限/未測定を判定する", () => {
  const r = { min: 3, max: 6 };
  assert.equal(classify(4, r), "in");
  assert.equal(classify(3, r), "in"); // 境界は内側
  assert.equal(classify(6, r), "in");
  assert.equal(classify(2.9, r), "low");
  assert.equal(classify(6.1, r), "high");
  assert.equal(classify("", r), "none");
  assert.equal(classify(null, r), "none");
  assert.equal(classify("abc", r), "none");
});

test("classify: レンジ未設定なら in 扱い（逸脱にしない）", () => {
  assert.equal(classify(999, { min: null, max: null }), "in");
  assert.equal(classify(999, null), "in");
});

test("isDeviation: low/high のみ true", () => {
  assert.equal(isDeviation("low"), true);
  assert.equal(isDeviation("high"), true);
  assert.equal(isDeviation("in"), false);
  assert.equal(isDeviation("none"), false);
});

test("rangeFor: 上書きがあれば優先、なければ既定", () => {
  const tank = { id: "t1", name: "x", ranges: { ph: { min: 6.0, max: 7.0 } } };
  assert.deepEqual(rangeFor(tank, "ph"), { min: 6.0, max: 7.0 });
  // kh は未上書き → 既定
  assert.deepEqual(rangeFor(tank, "kh"), {
    min: PARAM_BY_KEY.kh.min,
    max: PARAM_BY_KEY.kh.max,
  });
});

test("defaultRanges: 全パラメータを含む", () => {
  const d = defaultRanges();
  for (const key of Object.keys(PARAM_BY_KEY)) {
    assert.ok(d[key], `${key} が既定レンジにある`);
    assert.equal(typeof d[key].min, "number");
    assert.equal(typeof d[key].max, "number");
  }
});

test("seriesFor: 該当水槽・該当キーの点列を日付昇順で返し、状態を付ける", () => {
  const tank = { id: "t1", name: "x", ranges: {} }; // kh 既定 3〜6
  const entries = [
    { id: "e2", tankId: "t1", date: "2026-02-01", values: { kh: 7 } }, // high
    { id: "e1", tankId: "t1", date: "2026-01-01", values: { kh: 4 } }, // in
    { id: "e3", tankId: "t1", date: "2026-03-01", values: { kh: 2 } }, // low
    { id: "eX", tankId: "t2", date: "2026-01-15", values: { kh: 4 } }, // 別水槽 → 除外
    { id: "e4", tankId: "t1", date: "2026-04-01", values: { gh: 5 } }, // kh 無し → 除外
  ];
  const s = seriesFor(entries, "t1", "kh", tank);
  assert.deepEqual(
    s.map((p) => p.date),
    ["2026-01-01", "2026-02-01", "2026-03-01"],
  );
  assert.deepEqual(
    s.map((p) => p.status),
    ["in", "high", "low"],
  );
  assert.deepEqual(
    s.map((p) => p.value),
    [4, 7, 2],
  );
});

test("summarize: 逸脱件数と直近状態を集計する", () => {
  const tank = { id: "t1", name: "x", ranges: {} }; // kh 3〜6, ph 6.5〜7.5
  const entries = [
    { id: "e1", tankId: "t1", date: "2026-01-01", values: { kh: 4, ph: 7.0 } }, // 逸脱0
    { id: "e2", tankId: "t1", date: "2026-01-08", values: { kh: 8, ph: 8.0 } }, // 逸脱2(kh high, ph high)
  ];
  const sum = summarize(entries, tank);
  assert.equal(sum.total, 2);
  assert.equal(sum.deviations, 2);
  assert.equal(sum.latest.date, "2026-01-08");
  assert.equal(sum.latest.byKey.kh, "high");
  assert.equal(sum.latest.byKey.ph, "high");
  assert.equal(sum.byKey.kh.in, 1);
  assert.equal(sum.byKey.kh.high, 1);
});

test("upsertEntry: 同一水槽・同一日は values をマージする（他項目を失わない）", () => {
  const base = [
    { id: "e1", tankId: "t1", date: "2026-01-01", values: { ph: 7, kh: 4 } },
  ];
  // 同じ日に ph だけ入れ直す → kh は残る、ph は更新
  const merged = upsertEntry(base, {
    id: "e2",
    tankId: "t1",
    date: "2026-01-01",
    values: { ph: 6.8 },
  });
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].values, { ph: 6.8, kh: 4 });
  assert.equal(merged[0].id, "e1"); // 既存 id を保つ
});

test("upsertEntry: 別日・別水槽は新規追加し、元配列を破壊しない", () => {
  const base = [
    { id: "e1", tankId: "t1", date: "2026-01-01", values: { ph: 7 } },
  ];
  const a = upsertEntry(base, {
    id: "e2",
    tankId: "t1",
    date: "2026-01-02",
    values: { ph: 6.9 },
  });
  assert.equal(a.length, 2);
  const b = upsertEntry(base, {
    id: "e3",
    tankId: "t2",
    date: "2026-01-01",
    values: { ph: 8 },
  });
  assert.equal(b.length, 2); // 別水槽なので別レコード
  assert.equal(base.length, 1); // 破壊しない
});

test("entryValues: 同一水槽・同一日の values を返す/無ければ null", () => {
  const entries = [
    { id: "e1", tankId: "t1", date: "2026-01-01", values: { ph: 7 } },
  ];
  assert.deepEqual(entryValues(entries, "t1", "2026-01-01"), { ph: 7 });
  assert.equal(entryValues(entries, "t1", "2026-02-02"), null);
  assert.equal(entryValues(entries, "t2", "2026-01-01"), null);
});

test("normalizeRange: min>max を swap、正常はそのまま", () => {
  assert.deepEqual(normalizeRange({ min: 10, max: 5 }), { min: 5, max: 10 });
  assert.deepEqual(normalizeRange({ min: 3, max: 6 }), { min: 3, max: 6 });
  assert.deepEqual(normalizeRange({ min: 4, max: 4 }), { min: 4, max: 4 });
});

test("fmt: パラメータの小数桁で整形、無効値は —", () => {
  assert.equal(fmt(7, "ph"), "7.0");
  assert.equal(fmt(10, "no3"), "10"); // decimals 0
  // 半端な値は丸めて隠さない（判定と表示を食い違わせない）
  assert.equal(fmt(25.2, "no3"), "25.2");
  assert.equal(fmt(6.85, "ph"), "6.85");
  assert.equal(fmt(8.8612, "no3"), "8.861");
  assert.equal(fmt(0.5, "po4"), "0.50"); // decimals 2
  assert.equal(fmt("", "ph"), "—");
  assert.equal(fmt(null, "kh"), "—");
});

test("prefillDraft: 記録のある日付の値を読み込み、打ち込んだ欄は残す", () => {
  const draft = { date: "", ph: "", kh: "4" };
  const r = prefillDraft(draft, [], { ph: 6.8 });
  assert.equal(r.draft.ph, "6.8");
  assert.equal(r.draft.kh, "4");
  assert.deepEqual(r.keys, ["ph"]);
});

test("prefillDraft: 記録の無い日付へ変えたら読み込んだ値を残さない", () => {
  const first = prefillDraft({ ph: "", kh: "" }, [], { ph: 6.8, kh: 4 });
  const second = prefillDraft(first.draft, first.keys, null);
  assert.equal(second.draft.ph, "");
  assert.equal(second.draft.kh, "");
  assert.deepEqual(second.keys, []);
});

test("prefillDraft: 自分で打ち直して対象から外した欄は消さない", () => {
  const second = prefillDraft({ ph: "7.0", kh: "4" }, ["kh"], null);
  assert.equal(second.draft.ph, "7.0");
  assert.equal(second.draft.kh, "");
});

test("prefillDraft: 打ち込んだ欄は記録のある日付を選んでも上書きしない", () => {
  const r = prefillDraft({ ph: "7.0", kh: "" }, [], { ph: 6.8, kh: 4 });
  assert.equal(r.draft.ph, "7.0");
  assert.equal(r.draft.kh, "4");
  assert.deepEqual(r.keys, ["kh"]);
  assert.deepEqual(r.kept, [{ key: "ph", saved: 6.8 }]);
  // 次の日付へ移っても、打ち込んだ欄は残る（返した keys を引き継ぐ）。
  const next = prefillDraft(r.draft, r.keys, null);
  assert.equal(next.draft.ph, "7.0");
  assert.equal(next.draft.kh, "");
});

test("prefillDraft: 渡した下書きを書き換えない", () => {
  const draft = { ph: "6.8" };
  prefillDraft(draft, ["ph"], null);
  assert.equal(draft.ph, "6.8");
});

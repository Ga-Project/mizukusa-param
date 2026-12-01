"use client";
// AquaStrip — 水草パラメータの本体（端末内で完結する水質記録計）。
// 状態: 水槽・測定エントリ・目標レンジ。すべて localStorage に保存する。

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LaneChart from "./LaneChart";
import {
  PARAM_DEFS,
  rangeFor,
  seriesFor,
  summarize,
  fmt,
  makeId,
  upsertEntry,
  entryValues,
  prefillDraft,
  normalizeRange,
} from "../lib/water.mjs";
import {
  loadState,
  saveState,
  emptyState,
  STORAGE_KEY,
} from "../lib/storage.mjs";
import { makeBackup, validateBackup, isISODate } from "../lib/backup.mjs";
import { THEME_KEY } from "../lib/site.mjs";

type Range = { min: number; max: number };
type Tank = { id: string; name: string; ranges: Record<string, Range> };
type Entry = {
  id: string;
  tankId: string;
  date: string;
  values: Record<string, number>;
};
type State = {
  version: number;
  tanks: Tank[];
  entries: Entry[];
  activeTankId: string | null;
};

// 手引きは新しいタブで開く（入力途中の値を失わないため）。
const GUIDE_HREF = `${process.env.NEXT_PUBLIC_BASE_PATH || ""}/guide/`;

const STATUS_LABEL: Record<string, string> = {
  in: "レンジ内",
  low: "下限を下回る",
  high: "上限を超える",
  none: "未測定",
};

function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function emptyDraft(): Record<string, string> {
  const d: Record<string, string> = { date: "" };
  for (const p of PARAM_DEFS) d[p.key] = "";
  return d;
}

type Form = {
  values: Record<string, string>;
  keys: string[];
  kept: { key: string; saved: number }[];
};

function emptyForm(): Form {
  return { values: emptyDraft(), keys: [], kept: [] };
}

function prefillMessage(form: Form): string {
  const lines: string[] = [];
  if (form.keys.length > 0)
    lines.push("この日の記録を読み込みました。変えた項目だけが上書きされます。");
  for (const { key, saved } of form.kept) {
    const typed = form.values[key];
    if (!typed || Number(typed) === saved) continue;
    const label = PARAM_DEFS.find((p) => p.key === key)?.label ?? key;
    lines.push(
      `${label}は入力中の値のままです（この日の記録は ${saved}）。記録すると上書きされます。`,
    );
  }
  return lines.join(" ");
}

function ChemMark({ symbol }: { symbol: { t: string; sub?: string }[] }) {
  return (
    <span className="chem">
      {symbol.map((s, i) => (
        <span key={i}>
          {s.t}
          {s.sub ? <sub>{s.sub}</sub> : null}
        </span>
      ))}
    </span>
  );
}

export default function AquaStrip() {
  const [state, setState] = useState<State>(
    () => emptyState() as unknown as State,
  );
  const [hydrated, setHydrated] = useState(false);
  // 下書きの値と「自動で埋めた欄」は必ず一緒に更新する（片方だけ古いと打った値が消える）。
  const [form, setForm] = useState<Form>(emptyForm);
  const draft = form.values;
  const [alert, setAlert] = useState<{
    kind: "ok" | "err";
    msg: string;
    // 記録ボタンから離れた位置に出るので、表示位置まで寄せるエラー。
    reveal?: boolean;
  } | null>(null);
  const [theme, setTheme] = useState<"auto" | "light" | "dark">("auto");
  const [rangeDraft, setRangeDraft] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  // 日付欄は非制御(ref)にする。制御コンポーネントだと入力途中の再レンダーが
  // ネイティブ date セグメントの打鍵と競合して値が壊れる（ピッカー選択も打鍵も）。
  const dateRef = useRef<HTMLInputElement>(null);
  // 記録済みの値を読み込む。日付・水槽・データが変わったら前に読み込んだ値を空に戻し、
  // 別の日や別の水槽の値がそのまま記録されないようにする。
  const applyPrefill = useCallback(
    (existing: Record<string, number> | null) => {
      setForm((f) => {
        const r = prefillDraft(f.values, f.keys, existing);
        return { values: r.draft, keys: r.keys, kept: r.kept };
      });
    },
    [],
  );

  // マウント後に端末内データを復元（SSR と初期描画のズレを避ける）。
  useEffect(() => {
    setState(loadState() as unknown as State);
    if (dateRef.current) dateRef.current.value = todayISO();
    setHydrated(true);
    try {
      const t = window.localStorage.getItem(THEME_KEY);
      if (t === "light" || t === "dark") {
        setTheme(t);
        document.documentElement.dataset.theme = t;
      }
    } catch {
      /* localStorage 不可でも既定テーマで動く */
    }
  }, []);

  const activeTank = useMemo(
    () =>
      state.tanks.find((t) => t.id === state.activeTankId) ?? state.tanks[0],
    [state],
  );
  const sum = useMemo(
    () => (activeTank ? summarize(state.entries, activeTank) : null),
    [state.entries, activeTank],
  );

  // effect から最新の記録と表示中の水槽を参照する（記録のたびに effect を走らせないため ref）。
  const entriesRef = useRef(state.entries);
  entriesRef.current = state.entries;
  const activeIdRef = useRef(activeTank?.id);
  activeIdRef.current = activeTank?.id;

  // 選んでいる日付に、指定の水槽の記録があれば読み込み直す。
  const reloadPrefill = useCallback(
    (entries: Entry[], tankId: string | null | undefined) => {
      const date = dateRef.current?.value ?? "";
      applyPrefill(
        tankId && isISODate(date) ? entryValues(entries, tankId, date) : null,
      );
    },
    [applyPrefill],
  );

  // 復元の完了時と水槽の切替時: レンジ入力の一時 draft を破棄し、記録欄を読み込み直す。
  useEffect(() => {
    setRangeDraft({});
    if (hydrated) reloadPrefill(entriesRef.current, activeTank?.id);
  }, [activeTank?.id, hydrated, reloadPrefill]);

  // 別のタブで記録されたら読み直す（古い内容で上書きして記録を消さないため）。
  // 表示中の水槽は、残っていれば切り替えない。
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== STORAGE_KEY) return;
      const fresh = loadState() as unknown as State;
      const activeTankId = fresh.tanks.some((t) => t.id === activeIdRef.current)
        ? (activeIdRef.current ?? null)
        : fresh.activeTankId;
      setState({ ...fresh, activeTankId });
      reloadPrefill(fresh.entries, activeTankId);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [reloadPrefill]);

  // 記録ボタンのエラーは画面上部に出るので、押した人に見えるようにする。
  // （打鍵のたびに出うる保存失敗の警告では画面を動かさない）
  const alertRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (alert?.reveal)
      alertRef.current?.scrollIntoView({ block: "nearest" });
  }, [alert]);

  // 保存の成否を返す。呼び出し側は true のときだけ成功メッセージを出すこと
  // （失敗警告を成功アラートで上書きすると、消えるデータを「記録しました」と伝えてしまう）。
  const persist = useCallback((next: State): boolean => {
    setState(next);
    const ok = saveState(next);
    if (!ok)
      setAlert({
        kind: "err",
        msg: "端末内に保存できませんでした（プライベートモード／容量制限の可能性）。データは画面には反映されていますが、閉じると失われます。バックアップ書き出しをお使いください。",
      });
    return ok;
  }, []);

  const cycleTheme = () => {
    const next: "auto" | "light" | "dark" =
      theme === "auto" ? "light" : theme === "light" ? "dark" : "auto";
    setTheme(next);
    try {
      if (next === "auto") {
        delete document.documentElement.dataset.theme;
        window.localStorage.removeItem(THEME_KEY);
      } else {
        document.documentElement.dataset.theme = next;
        window.localStorage.setItem(THEME_KEY, next);
      }
    } catch {
      if (next === "auto") delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = next;
    }
  };

  const addTank = () => {
    const n = state.tanks.length + 1;
    const tank: Tank = {
      id: makeId(Date.now(), Math.random()),
      name: `水槽${n}`,
      ranges: {},
    };
    persist({ ...state, tanks: [...state.tanks, tank], activeTankId: tank.id });
  };

  const renameTank = () => {
    if (!activeTank) return;
    const name = window.prompt("水槽名", activeTank.name);
    if (name === null) return;
    const clean = name.trim().slice(0, 60) || activeTank.name;
    persist({
      ...state,
      tanks: state.tanks.map((t) =>
        t.id === activeTank.id ? { ...t, name: clean } : t,
      ),
    });
  };

  // レンジ編集: 入力中は文字列 draft を優先し、確定(blur)で min<=max に正規化する。
  // draft が無い間は現在のタンク値を表示する（クリア→即revert の非対称を解消）。
  const rangeVal = (key: string, edge: "min" | "max") => {
    const k = `${key}:${edge}`;
    if (rangeDraft[k] !== undefined) return rangeDraft[k];
    const r = activeTank ? rangeFor(activeTank, key) : { min: 0, max: 0 };
    return String(r[edge]);
  };
  const setRangeLive = (key: string, edge: "min" | "max", raw: string) => {
    setRangeDraft((d) => ({ ...d, [`${key}:${edge}`]: raw }));
    if (!activeTank) return;
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(n)) return; // 空/未確定はまだ反映しない
    const cur = rangeFor(activeTank, key);
    const nextRange = { ...cur, [edge]: n };
    persist({
      ...state,
      tanks: state.tanks.map((t) =>
        t.id === activeTank.id
          ? { ...t, ranges: { ...t.ranges, [key]: nextRange } }
          : t,
      ),
    });
  };
  const commitRange = (key: string) => {
    if (!activeTank) return;
    const norm = normalizeRange(rangeFor(activeTank, key));
    persist({
      ...state,
      tanks: state.tanks.map((t) =>
        t.id === activeTank.id
          ? { ...t, ranges: { ...t.ranges, [key]: norm } }
          : t,
      ),
    });
    setRangeDraft((d) => {
      const n = { ...d };
      delete n[`${key}:min`];
      delete n[`${key}:max`];
      return n;
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTank) return;
    const values: Record<string, number> = {};
    for (const p of PARAM_DEFS) {
      const raw = draft[p.key];
      if (raw !== "" && raw !== undefined) {
        const n = Number(raw);
        if (Number.isFinite(n)) values[p.key] = n;
      }
    }
    if (Object.keys(values).length === 0) {
      setAlert({
        kind: "err",
        msg: "少なくとも1つのパラメータに数値を入力してください。",
        reveal: true,
      });
      return;
    }
    // 日付が空や不完全なまま今日の記録を上書きしないよう、保存せずに知らせる。
    const date = dateRef.current?.value ?? "";
    if (!isISODate(date)) {
      setAlert({ kind: "err", msg: "測定日を入力してください。", reveal: true });
      return;
    }
    const entry: Entry = {
      id: makeId(Date.now(), Math.random()),
      tankId: activeTank.id,
      date,
      values,
    };
    // 同一日・同一水槽は values をマージして upsert（他項目を失わない）。
    const merged = state.entries.some(
      (en) => en.tankId === activeTank.id && en.date === date,
    );
    const saved = persist({
      ...state,
      entries: upsertEntry(state.entries, entry) as Entry[],
    });
    setForm(emptyForm());
    if (dateRef.current) dateRef.current.value = todayISO();
    // 保存できなかった場合は persist が警告を出しているので、上書きしない。
    if (saved) {
      setAlert({
        kind: "ok",
        msg: merged
          ? `${date} の測定を更新しました（入力した項目のみ反映）。`
          : `${date} の測定を記録しました。`,
      });
    }
  };

  const doExport = () => {
    const backup = makeBackup(
      { tanks: state.tanks, entries: state.entries },
      new Date().toISOString(),
    );
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mizukusa-param-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setAlert({ kind: "ok", msg: "バックアップを書き出しました。" });
  };

  const onImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = validateBackup(String(reader.result || ""));
      if (!res.ok) {
        setAlert({ kind: "err", msg: `取り込めませんでした: ${res.error}` });
        return;
      }
      // 取り込みは既存データを全置換する破壊的操作。現在データがあるときは確認を挟む。
      if (
        state.entries.length > 0 &&
        !window.confirm(
          "取り込むと、現在この端末に保存されている測定データはすべて置き換えられます（元に戻せません）。続けますか？",
        )
      ) {
        setAlert({ kind: "ok", msg: "取り込みを中止しました。" });
        return;
      }
      const { tanks, entries, activeTankId } = res.data;
      const next: State = {
        version: state.version,
        tanks,
        entries,
        activeTankId: activeTankId ?? tanks[0]?.id ?? null,
      };
      // 取り込んだ記録で読み直す（打った値は残し、記録と違えば知らせる）。
      reloadPrefill(next.entries, next.activeTankId);
      // 保存できなかった場合は persist が警告を出しているので、上書きしない。
      if (persist(next)) {
        setAlert({
          kind: "ok",
          msg: `取り込みました（水槽 ${tanks.length}・測定 ${entries.length} 件）。`,
        });
      }
    };
    reader.onerror = () =>
      setAlert({ kind: "err", msg: "ファイルを読み取れませんでした。" });
    reader.readAsText(file);
    e.target.value = "";
  };

  const themeLabel =
    theme === "auto"
      ? "配色: 自動"
      : theme === "light"
        ? "配色: 明"
        : "配色: 暗";
  const hasEntries = activeTank
    ? state.entries.some((en) => en.tankId === activeTank.id)
    : false;

  return (
    <div className="app">
      <header className="topbar">
        <div className="mark">
          <svg className="ripple" viewBox="0 0 40 40" aria-hidden="true">
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M4 15 q5 -7 10 0 t10 0 t10 0" opacity="0.55" />
              <path d="M4 22 q5 -7 10 0 t10 0 t10 0" />
              <path d="M4 29 q5 -7 10 0 t10 0 t10 0" opacity="0.55" />
            </g>
          </svg>
          <span className="word">
            <b>水景ログ</b>
            <small>Aqua Strip Chart</small>
          </span>
        </div>

        <label className="field" style={{ gap: 0 }}>
          <span className="target" style={{ marginBottom: 2 }}>
            水槽
          </span>
          <select
            className="ctl"
            aria-label="水槽を選ぶ"
            value={activeTank?.id ?? ""}
            onChange={(ev) =>
              persist({ ...state, activeTankId: ev.target.value })
            }
          >
            {state.tanks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="ctl ctl--ghost"
          onClick={renameTank}
          aria-label="水槽名を変更"
        >
          改名
        </button>
        <button type="button" className="ctl ctl--ghost" onClick={addTank}>
          ＋水槽
        </button>
        <button
          type="button"
          className="ctl ctl--ghost"
          onClick={cycleTheme}
        >
          {themeLabel}
        </button>
      </header>

      <main id="content" tabIndex={-1}>
        {alert && (
          <div
            ref={alertRef}
            className={`alert ${alert.kind}`}
            role={alert.kind === "err" ? "alert" : "status"}
          >
            <span aria-hidden="true">{alert.kind === "err" ? "⚠" : "✓"}</span>
            <span>{alert.msg}</span>
          </div>
        )}

        <div className="rackhead">
          <h1>{activeTank?.name ?? "水槽"}の水質推移</h1>
          {sum && sum.total > 0 && (
            <>
              <span className="meta tnum">
                測定 {sum.total} 回・直近 {sum.latest?.date}
              </span>
              <span
                className={`devcount ${sum.deviations > 0 ? "warn" : "ok"}`}
              >
                {sum.deviations > 0
                  ? `逸脱 ${sum.deviations} 件`
                  : "すべてレンジ内"}
              </span>
            </>
          )}
        </div>

        {hasEntries ? (
          <div
            className="rack"
            id="rack"
            tabIndex={-1}
            aria-label="パラメータ別の水質推移"
          >
            {PARAM_DEFS.map((p) => {
              const range = activeTank
                ? rangeFor(activeTank, p.key)
                : { min: p.min, max: p.max };
              const points = activeTank
                ? seriesFor(state.entries, activeTank.id, p.key, activeTank)
                : [];
              const latest = points[points.length - 1];
              const st = latest ? latest.status : "none";
              return (
                <section
                  className={`lane ${latest && (st === "low" || st === "high") ? "dev" : ""}`}
                  key={p.key}
                >
                  <div className="lane-rail">
                    <ChemMark symbol={p.symbol} />
                    <span className="pname">{p.label}</span>
                    <span className="reading tnum">
                      {latest ? (
                        <>
                          <span className="val">
                            {fmt(latest.value, p.key)}
                          </span>
                          <span className="unit">{p.unit}</span>
                        </>
                      ) : (
                        <span className="none">— 未測定</span>
                      )}
                    </span>
                    {latest && (
                      <span className={`pill ${st}`}>
                        <span className="dot" aria-hidden="true" />
                        {STATUS_LABEL[st]}
                      </span>
                    )}
                    <span className="target tnum">
                      目標{" "}
                      <b>
                        {range.min}〜{range.max}
                      </b>{" "}
                      {p.unit}
                    </span>
                  </div>
                  <div className="lane-plot">
                    {points.length > 0 ? (
                      <LaneChart
                        points={points}
                        range={range}
                        label={p.label}
                      />
                    ) : (
                      <div className="lane-empty">
                        <span className="hint">
                          この項目は未測定です。下の記録フォームから入力できます。
                        </span>
                      </div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="blank">
            <div className="big">まだ測定がありません</div>
            <p>
              下の記録フォームに、今日の水質（pH・硬度・栄養塩・水温など）を入力すると、
              <br />
              目標レンジ帯つきの推移グラフが各項目のレーンに描かれます。
            </p>
            <p className="help">
              <a href={GUIDE_HREF} target="_blank" rel="noopener">
                はじめての方へ: 水質記録のつけ方（新しいタブ）
              </a>
            </p>
          </div>
        )}

        {/* 入力ドロワー */}
        <section className="drawer">
          <h2>
            <span className="tab" aria-hidden="true" />
            測定を記録
          </h2>
          <p className="help">
            <a href={GUIDE_HREF} target="_blank" rel="noopener">
              試薬の単位が違うときの読み替え（新しいタブ）
            </a>
          </p>
          <form onSubmit={submit}>
            <div className="field-grid">
              <div className="field date">
                <label htmlFor="f-date">測定日</label>
                <input
                  id="f-date"
                  type="date"
                  aria-label="測定日"
                  ref={dateRef}
                  defaultValue=""
                  onChange={(e) => {
                    // 既存の測定がある日付を選んだら、その値を各欄に読み込む（マージ編集を直感的に）。
                    // 記録の無い日付や空欄に変えたら、前に読み込んだ値は残さない。
                    const date = e.target.value;
                    applyPrefill(
                      activeTank && isISODate(date)
                        ? entryValues(state.entries, activeTank.id, date)
                        : null,
                    );
                  }}
                  suppressHydrationWarning
                />
              </div>
              {PARAM_DEFS.map((p) => (
                <div className="field" key={p.key}>
                  <label htmlFor={`f-${p.key}`}>
                    {p.label}{" "}
                    <span className="u">{p.unit && `(${p.unit})`}</span>
                  </label>
                  <input
                    id={`f-${p.key}`}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    aria-label={`${p.label}${p.unit ? `（${p.unit}）` : ""}`}
                    placeholder={p.hint}
                    value={draft[p.key]}
                    onChange={(e) => {
                      const value = e.target.value;
                      // 自分で打ち直した欄は、自動読み込みの扱いから外す。
                      setForm((f) => ({
                        values: { ...f.values, [p.key]: value },
                        keys: f.keys.filter((k) => k !== p.key),
                        kept: f.kept,
                      }));
                    }}
                  />
                </div>
              ))}
            </div>
            <p className="prefill-note" role="status">
              {prefillMessage(form)}
            </p>
            <div className="actions">
              <button type="submit" className="ctl ctl--primary">
                記録する
              </button>
              <span className="spacer" />
              <button
                type="button"
                className="ctl ctl--ghost"
                onClick={doExport}
              >
                バックアップ書き出し
              </button>
              <button
                type="button"
                className="ctl ctl--ghost"
                onClick={() => fileRef.current?.click()}
              >
                取り込み
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                onChange={onImportFile}
                hidden
                aria-hidden="true"
              />
            </div>
          </form>
        </section>

        {/* 目標レンジ調整 */}
        <details className="drawer" style={{ marginTop: 14 }}>
          <summary
            className="ctl ctl--ghost"
            style={{
              display: "flex",
              width: "100%",
              justifyContent: "space-between",
              borderRadius: 16,
            }}
          >
            <span>目標レンジを調整（この水槽）</span>
            <span aria-hidden="true">▾</span>
          </summary>
          <div style={{ padding: "6px 18px 18px" }}>
            <p className="target" style={{ marginBottom: 12 }}>
              水草種・生体・CO₂添加の有無で適正は変わります。ご自身の環境に合わせて上限・下限を調整してください。
            </p>
            <div className="field-grid">
              {PARAM_DEFS.map((p) => (
                <div className="field" key={p.key}>
                  <label>
                    {p.label}{" "}
                    <span className="u">{p.unit && `(${p.unit})`}</span>
                  </label>
                  <div
                    style={{ display: "flex", gap: 8, alignItems: "center" }}
                    onBlur={(e) => {
                      // 下限→上限の移動では入れ替えない（打ち終える前に値が動くため）。
                      // 別ウィンドウへ移っただけのときは、欄がまだ選ばれているので揃えない。
                      if (
                        !e.currentTarget.contains(e.relatedTarget) &&
                        !e.currentTarget.contains(document.activeElement)
                      )
                        commitRange(p.key);
                    }}
                  >
                    <input
                      type="number"
                      step="any"
                      aria-label={`${p.label} 下限`}
                      value={rangeVal(p.key, "min")}
                      onChange={(e) =>
                        setRangeLive(p.key, "min", e.target.value)
                      }
                      style={{ minWidth: 0 }}
                    />
                    <span className="target" aria-hidden="true">
                      〜
                    </span>
                    <input
                      type="number"
                      step="any"
                      aria-label={`${p.label} 上限`}
                      value={rangeVal(p.key, "max")}
                      onChange={(e) =>
                        setRangeLive(p.key, "max", e.target.value)
                      }
                      style={{ minWidth: 0 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </details>
      </main>

      <footer className="foot">
        <p>
          <a href={GUIDE_HREF} target="_blank" rel="noopener">
            水質記録のつけ方（記録する項目・単位の読み替え・バックアップ／新しいタブ）
          </a>
        </p>
        <p>
          「水景ログ」は測定値をこの端末内（ブラウザ）にのみ保存します。サーバーへの送信・アカウント登録はありません。機種変更・ブラウザ変更の前にバックアップを書き出してください。
        </p>
        <p>
          表示する目標レンジは一般的な目安であり、水草・生体の飼育や水質管理に関する助言ではありません。生体の異常や病気が疑われる場合は専門家にご相談ください。
        </p>
        {!hydrated && <p aria-hidden="true">読み込み中…</p>}
      </footer>
    </div>
  );
}

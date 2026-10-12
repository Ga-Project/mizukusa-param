"use client";
// LaneChart — 1パラメータの記録紙（strip-chart の1ペン）。
// 目標レンジ帯を敷き、その上に測定の折れ線を通す。レンジ外の点は珊瑚色フレアで強調する。
//
// 座標系は実測した実ピクセル幅と 1:1（viewBox 単位 = 1css px）にする。
// これにより非等方スケール（preserveAspectRatio="none"）による円の楕円化・線幅ムラを避け、
// 署名要素である「珊瑚フレアの点」と「折れ線」がどの幅でも真円・均一線幅で描かれる。

import { useEffect, useRef, useState } from "react";
import { isDeviation } from "../lib/water.mjs";

type Pt = { date: string; value: number; status: "in" | "low" | "high" };

const H = 112;
const PAD = { l: 14, r: 50, t: 14, b: 22 };

function niceDomain(lo: number, hi: number) {
  if (lo === hi) {
    const p = Math.abs(lo) < 1 ? 0.5 : Math.abs(lo) * 0.15 + 0.5;
    return [lo - p, hi + p] as const;
  }
  const pad = (hi - lo) * 0.14;
  return [lo - pad, hi + pad] as const;
}

/** 日付 "YYYY-MM-DD" を "M/D" に。 */
function md(d: string) {
  const m = d.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[1])}/${Number(m[2])}` : d;
}

export default function LaneChart({
  points,
  range,
  label,
}: {
  points: Pt[];
  range: { min: number; max: number };
  label: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const cw = el.getBoundingClientRect().width;
      if (cw > 0) setW(Math.round(cw));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = Math.max(220, w);
  const values = points.map((p) => p.value);
  const lo = Math.min(range.min, ...values);
  const hi = Math.max(range.max, ...values);
  const [dLo, dHi] = niceDomain(lo, hi);

  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const y = (v: number) => PAD.t + (1 - (v - dLo) / (dHi - dLo)) * plotH;
  const x = (i: number) =>
    PAD.l +
    (points.length <= 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);

  const bandTop = y(range.max);
  const bandBottom = y(range.min);
  const line = points
    .map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(" ");
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <div ref={wrapRef} style={{ width: "100%" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        role="img"
        aria-label={`${label}の推移。目標レンジ ${range.min}〜${range.max}。測定 ${points.length} 件、うち逸脱 ${points.filter((p) => isDeviation(p.status)).length} 件。`}
      >
        {/* 記録紙のうすい横罫 */}
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            className="grid-line"
            x1={PAD.l}
            x2={W - PAD.r}
            y1={PAD.t + f * plotH}
            y2={PAD.t + f * plotH}
          />
        ))}

        {/* 目標レンジ帯（安全な水路） */}
        <rect
          className="band-rect"
          x={PAD.l}
          y={bandTop}
          width={plotW}
          height={Math.max(0, bandBottom - bandTop)}
        />
        <line
          className="band-edge"
          x1={PAD.l}
          x2={W - PAD.r}
          y1={bandTop}
          y2={bandTop}
        />
        <line
          className="band-edge"
          x1={PAD.l}
          x2={W - PAD.r}
          y1={bandBottom}
          y2={bandBottom}
        />
        <text className="edge-text" x={W - PAD.r + 6} y={bandTop + 3}>
          {range.max}
        </text>
        <text className="edge-text" x={W - PAD.r + 6} y={bandBottom + 3}>
          {range.min}
        </text>

        {/* 折れ線 */}
        {points.length > 1 && (
          <polyline className="series-line" points={line} />
        )}

        {/* 測定点（逸脱はフレア＋コーラル・真円） */}
        {points.map((p, i) => (
          <g key={i}>
            {isDeviation(p.status) && (
              <circle className="pt-flare" cx={x(i)} cy={y(p.value)} r={9} />
            )}
            <circle
              className={`pt${isDeviation(p.status) ? " dev" : ""}`}
              cx={x(i)}
              cy={y(p.value)}
              r={isDeviation(p.status) ? 5 : 3.5}
            />
          </g>
        ))}

        {/* X 軸ラベル（最初・最後の日付） */}
        {first && (
          <text className="axis-text" x={PAD.l} y={H - 6} textAnchor="start">
            {md(first.date)}
          </text>
        )}
        {points.length > 1 && last && (
          <text className="axis-text" x={W - PAD.r} y={H - 6} textAnchor="end">
            {md(last.date)}
          </text>
        )}
      </svg>
    </div>
  );
}

// 水草パラメータ（水景ログ）— トップページ。
// 本体は端末内で動くクライアントアプリ（AquaStrip）。ここはスキップリンクと本体マウント、
// 検索向けの情報（正規URLと構造化データ）だけ。
import type { Metadata } from "next";
import AquaStrip from "./components/AquaStrip";
import { SITE_NAME, SITE_URL } from "./lib/site.mjs";

export const metadata: Metadata = {
  alternates: { canonical: SITE_URL },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE_NAME,
  url: SITE_URL,
  applicationCategory: "UtilitiesApplication",
  operatingSystem: "Any",
  inLanguage: "ja",
  offers: { "@type": "Offer", price: "0", priceCurrency: "JPY" },
  description:
    "水草水槽の水質を日付ごとに記録し、目標レンジ帯を重ねた推移グラフで確認する無料ツール。",
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <a className="skip" href="#content">
        本文へスキップ
      </a>
      <AquaStrip />
    </>
  );
}

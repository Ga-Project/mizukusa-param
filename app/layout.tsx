import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const title = "水景ログ — 水草水槽の水質ログ＆目標レンジ逸脱フラグ";
const description =
  "水草・淡水水槽の水質（pH・KH・GH・NO₃・PO₄・水温）を日付ごとに記録し、目標レンジ帯を重ねた推移グラフで逸脱をひと目で確認できる無料ツール。登録不要・データは端末内に保存。";

export const metadata: Metadata = {
  title,
  description,
  applicationName: "水景ログ",
  keywords: [
    "水草",
    "水槽",
    "アクアリウム",
    "水質",
    "KH",
    "GH",
    "硝酸塩",
    "水質管理",
    "淡水",
  ],
  openGraph: {
    title,
    description,
    type: "website",
    locale: "ja_JP",
    siteName: "水景ログ",
  },
  twitter: { card: "summary", title, description },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>
        {/* アクセス解析（cookieless・秘密キー不要）: 全プロダクト共通の単一 GoatCounter サイト
            「ga-project」に集約する。製品ごとの数値は path（/mizukusa-param/）で区別される。 */}
        <script
          data-goatcounter="https://ga-project.goatcounter.com/count"
          async
          src="//gc.zgo.at/count.js"
        />
        {children}
      </body>
    </html>
  );
}

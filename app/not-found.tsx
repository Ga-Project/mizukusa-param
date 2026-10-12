// 404 — static export では out/404.html に書き出される（GitHub Pages 404）。
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "ページが見つかりません — 水景ログ",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="nf">
      <h1>404</h1>
      <p style={{ margin: "8px 0 20px" }}>
        お探しのページは見つかりませんでした。
      </p>
      <Link href="/">水景ログのトップへ戻る</Link>
    </main>
  );
}

// 水草パラメータ（水景ログ）— トップページ。
// 本体は端末内で動くクライアントアプリ（AquaStrip）。ここはスキップリンクと本体マウントだけ。
import AquaStrip from "./components/AquaStrip";

export default function Home() {
  return (
    <>
      <a className="skip" href="#content">
        本文へスキップ
      </a>
      <AquaStrip />
    </>
  );
}

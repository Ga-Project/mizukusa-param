// 記録のつけ方。数値の推奨はせず、記録の取り方とアプリの挙動だけを説明する。
import type { Metadata } from "next";
import { GUIDE_URL, OG_IMAGE, SITE_NAME, SITE_URL } from "../lib/site.mjs";

const title = "水草水槽の水質記録のつけ方 — 項目と単位の読み替え | 水景ログ";
const description =
  "水草水槽の水質を後から比べられる形で残すための手引き。pH・KH・GH・硝酸塩・リン酸塩・水温の記録項目、硝酸態窒素やリン酸態リンからの読み替え、バックアップの取り方。";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: GUIDE_URL },
  openGraph: {
    title,
    description,
    url: GUIDE_URL,
    type: "article",
    locale: "ja_JP",
    siteName: SITE_NAME,
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [OG_IMAGE.url],
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: SITE_NAME, item: SITE_URL },
    {
      "@type": "ListItem",
      position: 2,
      name: "水質記録のつけ方",
      item: GUIDE_URL,
    },
  ],
};

const home = `${process.env.NEXT_PUBLIC_BASE_PATH || ""}/`;

export default function Guide() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <a className="skip" href="#content">
        本文へスキップ
      </a>
      <div className="app guide">
        <header className="topbar">
          <a className="mark" href={home}>
            <svg className="ripple" viewBox="0 0 40 40" aria-hidden="true">
              <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M4 15 q5 -7 10 0 t10 0 t10 0" opacity="0.55" />
                <path d="M4 22 q5 -7 10 0 t10 0 t10 0" />
                <path d="M4 29 q5 -7 10 0 t10 0 t10 0" opacity="0.55" />
              </g>
            </svg>
            <span className="word">
              <b>水景ログ</b>
              <small>Aqua Strip Chart</small>
            </span>
          </a>
          <a className="ctl ctl--ghost" href={home}>
            記録画面へ
          </a>
        </header>
        <main id="content" tabIndex={-1}>
          <h1>水草水槽の水質記録のつけ方</h1>
          <p className="lede">
            試薬の読みは、一回ごとの値よりも「前と比べてどちらへ動いたか」が手がかりになります。後から比べられる形で残すための、項目と単位、手順をまとめました。
          </p>

          <section>
            <h2>記録する6項目</h2>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">項目</th>
                    <th scope="col">この記録計の単位</th>
                    <th scope="col">読むもの</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><th scope="row">pH</th><td>なし</td><td>酸性かアルカリ性か</td></tr>
                  <tr><th scope="row">KH<span className="sub nw">炭酸塩硬度</span></th><td>°dH</td><td>pHの動きにくさに関わる炭酸水素塩の量</td></tr>
                  <tr><th scope="row">GH<span className="sub nw">総硬度</span></th><td>°dH</td><td>カルシウムとマグネシウムの量</td></tr>
                  <tr><th scope="row"><span className="nw">硝酸塩</span></th><td>mg/L<span className="sub nw">NO₃として</span></td><td>窒素分の蓄積</td></tr>
                  <tr><th scope="row"><span className="nw">リン酸塩</span></th><td>mg/L<span className="sub nw">PO₄として</span></td><td>リン分の蓄積</td></tr>
                  <tr><th scope="row">水温</th><td>°C</td><td>測定時の温度</td></tr>
                </tbody>
              </table>
            </div>
            <p>全部をそろえる必要はありません。空欄の項目は記録されないので、毎回測る項目と、ときどき測る項目が混ざっていても大丈夫です。</p>
          </section>

          <section>
            <h2>試薬の表示単位を読み替える</h2>
            <p>同じ水でも、試薬や測定器によって数字の表し方が違います。別の表し方の数値をそのまま入れると、推移が途中で大きくずれて見えます。説明書で単位を確かめてから入力してください。</p>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">試薬の表示</th>
                    <th scope="col">入力する値への読み替え</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><th scope="row">硝酸態窒素<span className="sub nw">NO₃-N mg/L</span></th><td><span className="nw">× 約4.43</span><span className="sub nw">→ NO₃ mg/L</span></td></tr>
                  <tr><th scope="row">リン酸態リン<span className="sub nw">PO₄-P mg/L</span></th><td><span className="nw">× 約3.07</span><span className="sub nw">→ PO₄ mg/L</span></td></tr>
                  <tr><th scope="row">硬度 mg/L<span className="sub nw">CaCO₃換算</span></th><td><span className="nw">÷ 約17.8</span><span className="sub nw">→ °dH</span></td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2>比べやすい記録にする</h2>
            <ol>
              <li>測るタイミングをそろえます。水換えの前か後か、照明の点灯前か後かで値は変わるので、毎回同じ条件にします。</li>
              <li>同じ試薬を使い続けます。種類を替えた日は、前後の値を単純に比べないようにします。</li>
              <li>測った日付で記録します。後からまとめて入力するときは、測定日を選び直してください。</li>
            </ol>
          </section>

          <section>
            <h2>推移の読み方</h2>
            <p>項目ごとのレーンに、自分で決めた目標レンジが帯で重なります。直近の値が帯の外にあると、そのレーンに「下限を下回る」か「上限を超える」と表示されます。画面上部の<span className="nw">「逸脱 N件」</span>は、直近だけでなく、その水槽の全記録のうちレンジ外だった値の数です。</p>
            <p>レンジを変えると、過去の記録の判定も新しいレンジで数え直されます。</p>
          </section>

          <section>
            <h2>記録し直しとバックアップ</h2>
            <ul>
              <li>同じ水槽の同じ日付で記録し直すと、入力した項目だけが上書きされます。空欄にした項目は前の値のまま残ります。誤って入れた値は消せないので、正しい値で上書きしてください。</li>
              <li>記録はお使いのブラウザの中だけに保存されます。ブラウザのデータを消すと記録も消えます。</li>
              <li>「バックアップ書き出し」でファイルに保存できます。「取り込み」は今のデータに足すのではなく、ファイルの内容に置き換えます。</li>
            </ul>
          </section>

          <p className="cta">
            <a className="ctl ctl--primary" href={home}>
              水景ログで記録をはじめる
            </a>
          </p>
        </main>
        <footer className="foot">
          <p>記録画面の目標レンジは一般的な目安で、水草・生体の飼育や水質管理に関する助言ではありません。生体の異常や病気が疑われる場合は専門家にご相談ください。</p>
        </footer>
      </div>
    </>
  );
}

import React, { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { ContactSealGlyph, HelpSealGlyph, HomeScreenGlyph, NoticeScrollGlyph } from "./info-glyphs.jsx";
import { FragmentScanGlyph, MemoryBlockGlyph } from "./memory-glyphs.jsx";
import { AnnouncementList } from "./Announcements.jsx";
import { canPromptInstall, isStandaloneApp, promptInstall, subscribeInstallPrompt } from "../pwa/client.js";
import { pickLang, useSharedLang } from "../i18n/ui.js";
import "./help.css";

const QQ_GROUP = { id: "qq-group", label: "QQ群", value: "629987285" };

export const CONTACTS = [
  QQ_GROUP,
  { id: "qq", label: "QQ", value: "209926937" },
  { id: "wechat", label: "微信", value: "spshuxue2015" },
];

function defaultIntlContacts(lang, groupOnly) {
  const playUrl = lang === "ja" ? "https://hxh.ender-wiggin.com/ja/" : "https://hxh.ender-wiggin.com/en/";
  const site = {
    id: "site",
    label: lang === "ja" ? "公式サイト" : "Play URL",
    value: playUrl,
    href: playUrl,
  };
  if (groupOnly) return [site];
  return [
    site,
    {
      id: "github",
      label: lang === "ja" ? "不具合・要望 (GitHub)" : "Feedback & Issues (GitHub)",
      value: "GitHub / greed-island",
      href: "https://github.com/Ender-Wiggin2019/greed-island/issues",
    },
  ];
}

const COPY = {
  zh: {
    copied: "已复制",
    copyFailed: "请手动复制",
    copy: "复制",
    copyAria: (c) => (c.href ? `复制${c.label}` : `复制${c.label}号`),
    title: "帮助与联系",
    heroSub: "游戏目标是免费畅玩，一起收集贪婪之岛的集卡册吧。",
    contactTitle: "玩家交流与反馈",
    contactNote: "欢迎加入 QQ 群交流集卡心得。如有存档、兑换或游玩问题，欢迎通过个人 QQ 或微信联系店主。",
    saveTitle: "存档守则",
    saveRules: [
      {
        lead: "每天写出一次记忆卡。",
        body: "在「游戏设置 · 记忆卡」点「写出记忆卡文件」，存到「文件」或网盘，避免意外的数据丢失。",
      },
      {
        lead: "区块 0 自动存档。",
        body: "每次拆包后自动刷新；想留住的进度可以存入区块 1–3。",
      },
      {
        lead: "无痕浏览不会保存进度。",
        body: "请用普通标签页游玩。Safari 会清理 7 天未访问网站的数据，常回来看看，或保存到主屏幕。",
      },
      {
        lead: "进度突然回到起点？",
        body: "先别急着重新开包：打开记忆卡读取区块，或「扫描记忆卡碎片」找回旧进度。",
      },
      {
        lead: "联网匿名备份。",
        body: "联网游玩时，系统会自动保存匿名的进度快照用于排查异常与防丢兜底；日常跨设备仍请以记忆卡文件为准。",
      },
    ],
    openMemoryCard: "打开记忆卡",
    enterActivationCode: "输入补偿激活码",
    homeTitle: "保存到主屏幕",
    homeStandalone: "你正在使用主屏幕版本，卡图会缓存在本机，打开更快，网络不稳时也能浏览。",
    homeIntro: "像应用一样从主屏幕打开，全屏游玩；卡图缓存在本机，再次进入更快。",
    homeInstallBtn: "添加到主屏幕",
    homeInstalled: "已添加到主屏幕。",
    appleSteps: [
      "用 Safari 打开本页。",
      "点底部的「分享」按钮。",
      "选择「添加到主屏幕」，再点「添加」。",
    ],
    otherSteps: [
      "打开浏览器菜单（右上角的三个点）。",
      "选择「安装应用」或「添加到主屏幕」。",
    ],
    iosWarn:
      "iPhone / iPad 上，主屏幕版本与 Safari 标签页的存档互不相通。第一次从主屏幕打开前，先在 Safari 里写出记忆卡文件，再到主屏幕版本中读取。",
    noticesTitle: "岛屿公告",
    disclaimerTitle: "非营利粉丝二创声明",
    disclaimerBody: "本站为免费非营利粉丝二创网页项目，仅供《全职猎人》同好交流体验，与官方版权方无隶属关系。",
  },
  ja: {
    copied: "コピー完了",
    copyFailed: "手動でコピー",
    copy: "コピー",
    copyAria: (c) => `${c.label}をコピー`,
    title: "ヘルプ・お問い合わせ",
    heroSub: "完全無料で楽しめる、グリードアイランドのカード収集をみんなでコンプリートしよう。",
    contactTitle: "コミュニティ・お問い合わせ",
    contactNote: "感想やバグ報告、セーブに関するご相談などは GitHub Issues または下記リンクからお寄せください。",
    saveTitle: "セーブの心得",
    saveRules: [
      {
        lead: "毎日1回メモリーカードを書き出しましょう。",
        body: "「ゲーム設定 · メモリーカード」から「メモリーカードファイルを書き出す」を選び、端末やクラウドに保管すると不意のデータ消失を防げます。",
      },
      {
        lead: "ブロック 0 はオートセーブ。",
        body: "パック開封のたびに自動更新されます。残したい時点はブロック 1〜3 に手動保存できます。",
      },
      {
        lead: "プライベートブラウズでは保存されません。",
        body: "通常タブでプレイしてください。Safari は7日間未訪問のサイトデータを消去することがあるため、こまめに開くかホーム画面に追加してください。",
      },
      {
        lead: "進行が初期化されてしまったら？",
        body: "慌てて新しく開封せず、メモリーカードからブロック読込または「メモリーカード断片をスキャン」で旧データを探してみてください。",
      },
      {
        lead: "オンライン匿名バックアップ。",
        body: "オンライン時は不具合調査とデータ保護のため匿名スナップショットを自動保存します。端末移行は引き続きメモリーカードをご利用ください。",
      },
    ],
    openMemoryCard: "メモリーカードを開く",
    enterActivationCode: "補填アクティベーションコード入力",
    homeTitle: "ホーム画面に追加",
    homeStandalone: "ホーム画面アプリとして起動中です。カード画像は端末にキャッシュされ、より高速かつ安定して閲覧できます。",
    homeIntro: "ホーム画面からアプリのようにフルスクリーン起動できます。カード画像が端末にキャッシュされ次回以降も快適です。",
    homeInstallBtn: "ホーム画面に追加",
    homeInstalled: "ホーム画面に追加しました。",
    appleSteps: [
      "Safari でこのページを開きます。",
      "画面下部の「共有」ボタンをタップします。",
      "「ホーム画面に追加」を選び、「追加」をタップします。",
    ],
    otherSteps: [
      "ブラウザのメニュー（右上の3点アイコン）を開きます。",
      "「アプリをインストール」または「ホーム画面に追加」を選びます。",
    ],
    iosWarn:
      "iPhone / iPad では、ホーム画面版と Safari タブのセーブデータは共有されません。初めてホーム画面から開く前に Safari 側でメモリーカードファイルを書き出し、ホーム画面版で読み込んでください。",
    noticesTitle: "島のお知らせ",
    disclaimerTitle: "非公式ファンメイド作品について",
    disclaimerBody: "本サイトは完全無料・非営利の非公式ファンメイド作品（二次創作）です。原作・出版社および公式とは一切関係ありません。",
  },
  en: {
    copied: "Copied",
    copyFailed: "Copy manually",
    copy: "Copy",
    copyAria: (c) => `Copy ${c.label}`,
    title: "Help & Info",
    heroSub: "Built to play 100% free—let's complete the Greed Island card binder together.",
    contactTitle: "Community & Feedback",
    contactNote: "Share feedback, report bugs, or ask about save recovery via GitHub Issues or the links below.",
    saveTitle: "Save Guidelines",
    saveRules: [
      {
        lead: "Export your Memory Card daily.",
        body: "Open Settings · Memory Card and click Export Memory Card File to back it up to Files or cloud storage against accidental data loss.",
      },
      {
        lead: "Block 0 auto-saves.",
        body: "Updates automatically after every pack opening; store checkpoints you want to keep in Blocks 1–3.",
      },
      {
        lead: "Private browsing does not keep saves.",
        body: "Always play in a normal tab. Safari may clear data for sites unvisited for 7 days—visit regularly or add to your Home Screen.",
      },
      {
        lead: "Progress suddenly reset?",
        body: "Don't open new packs yet—open Memory Card to load a block, or run Scan Memory Card Fragments to recover your old save.",
      },
      {
        lead: "Automatic anonymous backup.",
        body: "While online, anonymous progress snapshots are quietly backed up for troubleshooting and recovery; continue using Memory Card files for device transfers.",
      },
    ],
    openMemoryCard: "Open Memory Card",
    enterActivationCode: "Redeem Compensation Code",
    homeTitle: "Add to Home Screen",
    homeStandalone: "You are playing in Home Screen mode. Card art is cached locally for faster loading even on shaky connections.",
    homeIntro: "Launch full-screen from your Home Screen like an app; card art caches locally for instant revisits.",
    homeInstallBtn: "Add to Home Screen",
    homeInstalled: "Added to Home Screen.",
    appleSteps: [
      "Open this page in Safari.",
      "Tap the Share button at the bottom.",
      "Choose \"Add to Home Screen\", then tap \"Add\".",
    ],
    otherSteps: [
      "Open the browser menu (three dots at the top right).",
      "Choose \"Install app\" or \"Add to Home Screen\".",
    ],
    iosWarn:
      "On iPhone / iPad, Home Screen saves are separate from Safari tabs. Export a Memory Card file in Safari before launching from the Home Screen for the first time, then import it there.",
    noticesTitle: "Island Announcements",
    disclaimerTitle: "Fan Project Disclaimer",
    disclaimerBody: "This is a free, non-commercial, unofficial fan-made project created out of love for Hunter × Hunter. Not affiliated with or endorsed by the official copyright holders.",
  },
};

function isAppleMobile() {
  try {
    const ua = navigator.userAgent || "";
    return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  } catch {
    return false;
  }
}

function ContactRow({ contact, copyText, playClick, c }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const isLink = Boolean(contact.href);
  const copyPayload = contact.href || contact.value;
  return (
    <li className="gi-contact" style={isLink ? { gridTemplateColumns: "minmax(0, 1fr) auto" } : undefined}>
      {isLink ? (
        <div style={{ display: "grid", gap: "2px", minWidth: 0 }}>
          <span className="gi-contact-label">{contact.label}</span>
          <a
            className="gi-contact-value"
            href={contact.href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ textDecoration: "underline", textUnderlineOffset: "3px" }}
          >
            {contact.value}
          </a>
        </div>
      ) : (
        <>
          <span className="gi-contact-label">{contact.label}</span>
          <b className="gi-contact-value">{contact.value}</b>
        </>
      )}
      <button
        type="button"
        className="secondary gi-contact-copy"
        onClick={async () => {
          playClick();
          try {
            await copyText(copyPayload);
            setCopied(true);
            setFailed(false);
            setTimeout(() => setCopied(false), 2200);
          } catch {
            setFailed(true);
          }
        }}
        aria-label={c.copyAria(contact)}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
        <span>{copied ? c.copied : failed ? c.copyFailed : c.copy}</span>
      </button>
    </li>
  );
}

export function ContactList({ groupOnly = false, contacts: customContacts = null, copyText, playClick, lang: explicitLang }) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  const contacts = Array.isArray(customContacts) && customContacts.length > 0
    ? customContacts
    : lang === "zh"
      ? (groupOnly ? [QQ_GROUP] : CONTACTS)
      : defaultIntlContacts(lang, groupOnly);
  return (
    <ul className="gi-contacts">
      {contacts.map((contact) => (
        <ContactRow key={contact.id} contact={contact} copyText={copyText} playClick={playClick} c={c} />
      ))}
    </ul>
  );
}

/**
 * Help & contact page, shared by both editions. Edition-neutral wording;
 * the edition passes its own announcements and navigation callbacks.
 */
export default function HelpPage({
  announcements = [],
  contacts = null,
  copyText,
  onOpenMemoryCard,
  recoverHref = "#recover",
  sounds = {},
  translateText = null,
  lang: explicitLang,
}) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  const playClick = sounds.click ?? (() => {});
  const [standalone] = useState(isStandaloneApp);
  const [apple] = useState(isAppleMobile);
  const [installable, setInstallable] = useState(canPromptInstall);
  const [installNote, setInstallNote] = useState("");
  useEffect(() => subscribeInstallPrompt(setInstallable), []);

  return (
    <section className="gi-help" aria-labelledby="gi-help-title">
      <header className="gi-help-hero">
        <HelpSealGlyph size={30} />
        <div>
          <h1 id="gi-help-title">{c.title}</h1>
          <p>{c.heroSub}</p>
        </div>
      </header>

      <div className="gi-help-grid">
        <section className="gi-help-card" aria-labelledby="gi-help-contact">
          <h2 id="gi-help-contact">
            <ContactSealGlyph size={18} />
            {c.contactTitle}
          </h2>
          <p className="gi-help-note">{c.contactNote}</p>
          <ContactList contacts={contacts} copyText={copyText} playClick={playClick} lang={lang} />
        </section>

        <section className="gi-help-card" aria-labelledby="gi-help-save">
          <h2 id="gi-help-save">
            <MemoryBlockGlyph size={18} />
            {c.saveTitle}
          </h2>
          <ul className="gi-help-list">
            {c.saveRules.map((rule) => (
              <li key={rule.lead}>
                <strong>{rule.lead}</strong>
                {rule.body}
              </li>
            ))}
          </ul>
          <div className="mcx-actions">
            {onOpenMemoryCard && (
              <button type="button" className="gold-btn" onClick={() => { playClick(); onOpenMemoryCard(); }}>
                {c.openMemoryCard}
              </button>
            )}
            <a className="secondary" href={recoverHref} onClick={() => playClick()}>
              {c.enterActivationCode}
            </a>
          </div>
        </section>

        <section className="gi-help-card" aria-labelledby="gi-help-home">
          <h2 id="gi-help-home">
            <HomeScreenGlyph size={18} />
            {c.homeTitle}
          </h2>
          {standalone ? (
            <p className="gi-help-note">{c.homeStandalone}</p>
          ) : (
            <>
              <p className="gi-help-note">{c.homeIntro}</p>
              {installable && (
                <div className="mcx-actions">
                  <button
                    type="button"
                    className="gold-btn"
                    onClick={async () => {
                      playClick();
                      const accepted = await promptInstall();
                      setInstallNote(accepted ? c.homeInstalled : "");
                    }}
                  >
                    <HomeScreenGlyph size={15} />
                    <span>{c.homeInstallBtn}</span>
                  </button>
                </div>
              )}
              {installNote && <p className="gi-help-note">{installNote}</p>}
              <ol className="gi-help-steps">
                {(apple ? c.appleSteps : c.otherSteps).map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </>
          )}
          <p className="gi-help-warn">
            <FragmentScanGlyph size={14} />
            <span>{c.iosWarn}</span>
          </p>
        </section>

        <section className="gi-help-card is-wide" aria-labelledby="gi-help-notices">
          <h2 id="gi-help-notices">
            <NoticeScrollGlyph size={18} />
            {c.noticesTitle}
          </h2>
          <AnnouncementList items={announcements} translateText={translateText} lang={lang} />
        </section>

        <section className="gi-help-card is-wide" aria-labelledby="gi-help-disclaimer" style={{ order: 3 }}>
          <h2 id="gi-help-disclaimer">
            <HelpSealGlyph size={18} />
            {c.disclaimerTitle}
          </h2>
          <p className="gi-help-note">{c.disclaimerBody}</p>
        </section>
      </div>
    </section>
  );
}

import React, { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { ContactSealGlyph, HelpSealGlyph, HomeScreenGlyph, NoticeScrollGlyph } from "./info-glyphs.jsx";
import { FragmentScanGlyph, MemoryBlockGlyph } from "./memory-glyphs.jsx";
import { AnnouncementList } from "./Announcements.jsx";
import { canPromptInstall, isStandaloneApp, promptInstall, subscribeInstallPrompt } from "../pwa/client.js";
import "./help.css";

const QQ_GROUP = { id: "qq-group", label: "QQ群", value: "629987285" };

export const CONTACTS = [
  QQ_GROUP,
  { id: "qq", label: "QQ", value: "209926937" },
  { id: "wechat", label: "微信", value: "spshuxue2015" },
];

function isAppleMobile() {
  try {
    const ua = navigator.userAgent || "";
    return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  } catch {
    return false;
  }
}

function ContactRow({ contact, copyText, playClick }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <li className="gi-contact">
      <span className="gi-contact-label">{contact.label}</span>
      <b className="gi-contact-value">{contact.value}</b>
      <button
        type="button"
        className="secondary gi-contact-copy"
        onClick={async () => {
          playClick();
          try {
            await copyText(contact.value);
            setCopied(true);
            setFailed(false);
            setTimeout(() => setCopied(false), 2200);
          } catch {
            setFailed(true);
          }
        }}
        aria-label={`复制${contact.label}号`}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
        <span>{copied ? "已复制" : failed ? "请手动复制" : "复制"}</span>
      </button>
    </li>
  );
}

export function ContactList({ groupOnly = false, copyText, playClick }) {
  const contacts = groupOnly ? [QQ_GROUP] : CONTACTS;
  return (
    <ul className="gi-contacts">
      {contacts.map((contact) => (
        <ContactRow key={contact.id} contact={contact} copyText={copyText} playClick={playClick} />
      ))}
    </ul>
  );
}

/**
 * Help & contact page, shared by both editions. Edition-neutral wording;
 * the edition passes its own announcements and navigation callbacks.
 */
export default function HelpPage({ announcements = [], copyText, onOpenMemoryCard, recoverHref = "#recover", sounds = {} }) {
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
          <h1 id="gi-help-title">帮助与联系</h1>
          <p>游戏目标是免费畅玩，一起收集贪婪之岛的集卡册吧。</p>
        </div>
      </header>

      <div className="gi-help-grid">
        <section className="gi-help-card" aria-labelledby="gi-help-contact">
          <h2 id="gi-help-contact">
            <ContactSealGlyph size={18} />
            玩家交流与反馈
          </h2>
          <p className="gi-help-note">欢迎加入 QQ 群交流集卡心得。如有存档、兑换或游玩问题，欢迎通过个人 QQ 或微信联系店主。</p>
          <ContactList copyText={copyText} playClick={playClick} />
        </section>

        <section className="gi-help-card" aria-labelledby="gi-help-save">
          <h2 id="gi-help-save">
            <MemoryBlockGlyph size={18} />
            存档守则
          </h2>
          <ul className="gi-help-list">
            <li>
              <strong>每天写出一次记忆卡。</strong>
              在「游戏设置 · 记忆卡」点「写出记忆卡文件」，存到「文件」或网盘，避免意外的数据丢失。
            </li>
            <li>
              <strong>区块 0 自动存档。</strong>
              每次拆包后自动刷新；想留住的进度可以存入区块 1–3。
            </li>
            <li>
              <strong>无痕浏览不会保存进度。</strong>
              请用普通标签页游玩。Safari 会清理 7 天未访问网站的数据，常回来看看，或保存到主屏幕。
            </li>
            <li>
              <strong>进度突然回到起点？</strong>
              先别急着重新开包：打开记忆卡读取区块，或「扫描记忆卡碎片」找回旧进度。
            </li>
          </ul>
          <div className="mcx-actions">
            {onOpenMemoryCard && (
              <button type="button" className="gold-btn" onClick={() => { playClick(); onOpenMemoryCard(); }}>
                打开记忆卡
              </button>
            )}
            <a className="secondary" href={recoverHref} onClick={() => playClick()}>
              输入补偿激活码
            </a>
          </div>
        </section>

        <section className="gi-help-card" aria-labelledby="gi-help-home">
          <h2 id="gi-help-home">
            <HomeScreenGlyph size={18} />
            保存到主屏幕
          </h2>
          {standalone ? (
            <p className="gi-help-note">你正在使用主屏幕版本，卡图会缓存在本机，打开更快，网络不稳时也能浏览。</p>
          ) : (
            <>
              <p className="gi-help-note">像应用一样从主屏幕打开，全屏游玩；卡图缓存在本机，再次进入更快。</p>
              {installable && (
                <div className="mcx-actions">
                  <button
                    type="button"
                    className="gold-btn"
                    onClick={async () => {
                      playClick();
                      const accepted = await promptInstall();
                      setInstallNote(accepted ? "已添加到主屏幕。" : "");
                    }}
                  >
                    <HomeScreenGlyph size={15} />
                    <span>添加到主屏幕</span>
                  </button>
                </div>
              )}
              {installNote && <p className="gi-help-note">{installNote}</p>}
              <ol className="gi-help-steps">
                {apple ? (
                  <>
                    <li>用 Safari 打开本页。</li>
                    <li>点底部的「分享」按钮。</li>
                    <li>选择「添加到主屏幕」，再点「添加」。</li>
                  </>
                ) : (
                  <>
                    <li>打开浏览器菜单（右上角的三个点）。</li>
                    <li>选择「安装应用」或「添加到主屏幕」。</li>
                  </>
                )}
              </ol>
            </>
          )}
          <p className="gi-help-warn">
            <FragmentScanGlyph size={14} />
            <span>
              iPhone / iPad 上，主屏幕版本与 Safari 标签页的存档互不相通。第一次从主屏幕打开前，先在 Safari 里写出记忆卡文件，再到主屏幕版本中读取。
            </span>
          </p>
        </section>

        <section className="gi-help-card is-wide" aria-labelledby="gi-help-notices">
          <h2 id="gi-help-notices">
            <NoticeScrollGlyph size={18} />
            岛屿公告
          </h2>
          <AnnouncementList items={announcements} />
        </section>
      </div>
    </section>
  );
}

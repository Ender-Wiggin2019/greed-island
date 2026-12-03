import React, { useLayoutEffect, useRef, useState } from "react";
import { Catalog, CardDetail } from "./Collection";
import Dialog from "./Dialog";
import { series } from "../game";

export default function PoolDialog({ pack, cards, owned, onClose }) {
  const [selected, select] = useState(null);
  const list = useRef(null);
  const returnPosition = useRef({ scroll: 0, focus: null });
  function inspect(card, variant) {
    returnPosition.current = {
      scroll: list.current.parentElement.scrollTop,
      focus: document.activeElement,
    };
    select({ card, variant });
  }
  useLayoutEffect(() => {
    const body = list.current.parentElement;
    body.scrollTop = selected ? 0 : returnPosition.current.scroll;
    if (!selected) returnPosition.current.focus?.focus({ preventScroll: true });
  }, [selected]);
  return (
    <Dialog
      title={selected ? selected.card.name : series[pack.id].title + " · 卡池"}
      wide
      onClose={onClose}
      footer={
        selected && (
          <button className="secondary" onClick={() => select(null)}>
            返回卡池
          </button>
        )
      }
    >
      <div ref={list} hidden={Boolean(selected)}>
        <p className="pool-info">
          每包随机抽取 {pack.cardsPerPack} 张，每张全幅异画概率为{" "}
          {Number((pack.altChance * 100).toFixed(2))}%。
        </p>
        <Catalog
          cards={cards.filter((c) => c.type !== "gm")}
          owned={owned}
          initialType={pack.filter}
          pool
          onDetail={inspect}
        />
      </div>
      {selected && (
        <CardDetail
          key={selected.card.id}
          card={selected.card}
          initialVariant={selected.variant}
          owned={owned}
        />
      )}
    </Dialog>
  );
}

import React, { useState } from "react";
import { ImageOff } from "lucide-react";
import { artURL } from "../game";

export default function CardImage({
  card,
  variant,
  thumbnail = false,
  className = "",
}) {
  const [failed, setFailed] = useState("");
  const art = artURL(card.id, variant);
  const preview = art.replace("/art/island/", "/art/island-thumbs/");
  const src = thumbnail && failed !== preview && failed !== art ? preview : art;
  if (failed === art)
    return (
      <span className={className + " art-unavailable"}>
        <ImageOff size={17} />
        插画暂不可用
      </span>
    );
  return (
    <img
      className={className}
      src={src}
      alt={card.name + (variant === "alt" ? " · 全幅异画" : " · 通常版")}
      loading={thumbnail ? "lazy" : "eager"}
      decoding={thumbnail ? "async" : "sync"}
      onError={() => setFailed(src)}
    />
  );
}

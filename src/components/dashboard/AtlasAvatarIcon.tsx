import type { CSSProperties } from "react";
import tiloAvatar from "@/assets/tilo-avatar.webp";

type AtlasAvatarIconProps = {
  size?: number | string;
  className?: string;
  style?: CSSProperties;
  animated?: boolean;
};

const AtlasAvatarIcon = ({ size, className = "", style, animated = true }: AtlasAvatarIconProps) => {
  const dimensionStyle: CSSProperties =
    size === undefined
      ? {}
      : {
          width: typeof size === "number" ? `${size}px` : size,
          height: typeof size === "number" ? `${size}px` : size,
        };

  return (
    <span
      aria-hidden="true"
      className={`atlas-avatar-icon ${animated ? "atlas-avatar-icon--animated" : ""} ${className}`}
      style={{ ...dimensionStyle, ...style }}
    >
      {/* Rosto do Tilo, o urso de boina (29/11/2026); os olhos já vêm na imagem. */}
      <img
        src={tiloAvatar}
        alt=""
        draggable={false}
        className="atlas-avatar-icon__image"
      />
    </span>
  );
};

export default AtlasAvatarIcon;

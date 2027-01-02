import type { CSSProperties } from "react";
import { AvatarDoTilo, type ExpressaoDoTilo } from "@/components/tilo/RostoDoTilo";

type AtlasAvatarIconProps = {
  size?: number | string;
  className?: string;
  style?: CSSProperties;
  /** Pisca de vez em quando. */
  animated?: boolean;
  expressao?: ExpressaoDoTilo;
};

/** A "foto" do Tilo nas conversas do painel. Sem `size`, mede 1em. */
const AtlasAvatarIcon = ({ size, className, style, animated = true, expressao }: AtlasAvatarIconProps) => (
  <AvatarDoTilo tamanho={size} pisca={animated} expressao={expressao} className={className} style={style} />
);

export default AtlasAvatarIcon;

import Svg, { Path, type SvgProps } from "react-native-svg";

/** The menu's two lines, the lower one shorter. */
export function MenuGlyph({ size = 24, color }: SvgProps & { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Path d="M4 9h16M4 15h10" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

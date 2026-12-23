import Svg, { G, Path, Rect } from "react-native-svg";

const BLUE = "#0e6fff";
const WHITE = "#ffffff";
const MARK_PATH =
  "M180 40c0-22.091-35.817-40-80-40S20 17.909 20 40c0 11.947 10.475 22.67 27.084 30C30.474 77.33 20 88.053 20 100s10.475 22.671 27.084 30C30.474 137.329 20 148.053 20 160c0 22.091 35.817 40 80 40s80-17.909 80-40c0-11.947-10.475-22.671-27.084-30C169.525 122.671 180 111.947 180 100s-10.475-22.67-27.084-30C169.525 62.67 180 51.947 180 40";

/** Wok's mark: white 3-row emblem on a blue rounded square. */
export function OmniMark({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessible={false}>
      <Rect width={64} height={64} rx={14} fill={BLUE} />
      <G transform="translate(12, 12) scale(0.2)">
        <Path d={MARK_PATH} fill={WHITE} />
      </G>
    </Svg>
  );
}

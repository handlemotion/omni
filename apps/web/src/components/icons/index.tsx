import omniMark from "./omni-mark.svg";

function Icon({ src, size }: { src: string; size: number }) {
  return <img data-slot="icon" src={src} width={size} height={size} alt="" className="shrink-0" />;
}

export const IconOmniMark = ({ size = 28 }: { size?: number }) => (
  <Icon src={omniMark} size={size} />
);

export function WokMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 200" fill="currentColor" className={className}>
      <path d="M180 40c0-22.091-35.817-40-80-40S20 17.909 20 40c0 11.947 10.475 22.67 27.084 30C30.474 77.33 20 88.053 20 100s10.475 22.671 27.084 30C30.474 137.329 20 148.053 20 160c0 22.091 35.817 40 80 40s80-17.909 80-40c0-11.947-10.475-22.671-27.084-30C169.525 122.671 180 111.947 180 100s-10.475-22.67-27.084-30C169.525 62.67 180 51.947 180 40" />
    </svg>
  );
}

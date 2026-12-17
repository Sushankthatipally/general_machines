import {
  Box,
  Check,
  ChevronRight,
  ExternalLink,
  Grid2x2,
  Info,
  Layers,
  Minus,
  Pencil,
  Sparkles,
  Trash,
  TriangleExclamationPoint,
  X,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

/** Small stroke icons. Most come from lucide; the road mark is drawn here. */
type P = React.SVGProps<SVGSVGElement>;

function Svg({ children, ...p }: P) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...p}
    >
      {children}
    </svg>
  );
}

function sized(Icon: LucideIcon) {
  function Sized(p: LucideProps) {
    return <Icon size={16} aria-hidden="true" {...p} />;
  }
  Sized.displayName = Icon.displayName;
  return Sized;
}

export const PenIcon = sized(Pencil);
export const TrashIcon = sized(Trash);
export const TopViewIcon = sized(Grid2x2);
export const CubeIcon = sized(Box);
export const LayersIcon = sized(Layers);
export const CheckIcon = sized(Check);
export const XIcon = sized(X);
export const AlertIcon = sized(TriangleExclamationPoint);
export const MinusIcon = sized(Minus);
export const InfoIcon = sized(Info);
export const SparkIcon = sized(Sparkles);
export const ChevronIcon = sized(ChevronRight);
export const ExternalIcon = sized(ExternalLink);

export const RoadIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 20L9 4M18 20L15 4M12 6v2M12 11v2M12 16v2" />
  </Svg>
);
/** The app mark: a plot outline with a stepped building rising from it. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--primary)" />
      <path d="M7 24l5-2.5 13 2.5-5 2.5z" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" opacity="0.7" />
      <path d="M12 21V12h4v-4h4v14.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Eigene Symbole für Geometrie-Werkzeuge, die es bei Tabler nicht gibt (Stil wie Tabler).
type P = { size?: number };
const Svg = ({ size = 20, children }: P & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
const Dot = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r={1.6} fill="currentColor" />;

export const IconGeoPerpendicular = (p: P) => (
  <Svg {...p}>
    <path d="M3 20h18M12 20V4" />
    <path d="M12 16h4v4" strokeWidth={1.5} />
  </Svg>
);
export const IconGeoParallel = (p: P) => (
  <Svg {...p}>
    <path d="M4 17L17 4M8 20L20 8" />
  </Svg>
);
export const IconGeoBisector = (p: P) => (
  <Svg {...p}>
    <path d="M4 16h16" />
    <Dot x={4} y={16} />
    <Dot x={20} y={16} />
    <path d="M12 3v18" strokeDasharray="2 2.5" />
  </Svg>
);
export const IconGeoMidpoint = (p: P) => (
  <Svg {...p}>
    <path d="M3 18L21 6" />
    <Dot x={3} y={18} />
    <Dot x={21} y={6} />
    <circle cx={12} cy={12} r={2.4} fill="currentColor" />
  </Svg>
);
export const IconGeoIntersect = (p: P) => (
  <Svg {...p}>
    <path d="M3 5l18 14M3 19L21 5" />
    <circle cx={12} cy={12} r={2.6} fill="currentColor" />
  </Svg>
);
export const IconGeoSegment = (p: P) => (
  <Svg {...p}>
    <path d="M5 19L19 5" />
    <Dot x={5} y={19} />
    <Dot x={19} y={5} />
  </Svg>
);
export const IconGeoLine = (p: P) => (
  <Svg {...p}>
    <path d="M2 22L22 2" />
    <Dot x={8} y={16} />
    <Dot x={16} y={8} />
  </Svg>
);
export const IconGeoRay = (p: P) => (
  <Svg {...p}>
    <path d="M5 19L22 2" />
    <Dot x={5} y={19} />
    <Dot x={13} y={11} />
  </Svg>
);
export const IconGeoSegmentFixed = (p: P) => (
  <Svg {...p}>
    <path d="M4 16h16" />
    <Dot x={4} y={16} />
    <Dot x={20} y={16} />
    <path d="M4 9v3M20 9v3M4 10.5h16" strokeWidth={1.3} />
  </Svg>
);
export const IconGeoReflectPoint = (p: P) => (
  <Svg {...p}>
    <path d="M3 9l5-5 3 6zM21 15l-5 5-3-6z" />
    <circle cx={12} cy={12} r={1.6} fill="currentColor" />
  </Svg>
);
export const IconGeoTranslate = (p: P) => (
  <Svg {...p}>
    <path d="M3 10l4-6 3 6zM14 20l4-6 3 6z" />
    <path d="M8 14l5 3M13 17h-3M13 17l-1-2.5" strokeWidth={1.5} />
  </Svg>
);
export const IconGeoAngleBisector = (p: P) => (
  <Svg {...p}>
    <path d="M3 20h18M3 20L15 4" />
    <path d="M3 20l17-8" strokeDasharray="2 2.5" />
  </Svg>
);

export const SECURITY_ALIGN_DEFAULT = {
  offsetX: 0,
  offsetY: 0,
  scaleX: 1,
  scaleY: 1
} as const;

// Trace the cropped scanner with room for the outer glyphs of both ASCII drawings.
// The animated field stays visible above the belts and below the cabinet.
export const SECURITY_HOVER_CLIP = `polygon(
  0% 68%, 6% 68%, 6% 65%, 22% 64%, 22% 24%, 30% 20%,
  30% 11%, 34% 8%, 34% 0%, 58% 0%, 86% 9%, 86% 26%,
  92% 26%, 92% 63%, 100% 65%, 100% 85%, 86% 85%, 86% 89%,
  57% 96%, 48% 96%, 17% 97%, 17% 100%, 9% 100%, 0% 93%
)`;

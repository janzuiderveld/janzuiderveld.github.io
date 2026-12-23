export const CAMERA_ALIGN_DEFAULT = {
  "offsetX": 0.5,
  "offsetY": -3,
  "scaleX": 1.1,
  "scaleY": 1.1,
  "stretchX": 0.98,
  "stretchY": 0.9199999999999999
} as const;

// Edges of the object in the main picture, as fractions of the file.
export const CAMERA_SUBJECT = { size: [1024, 1024], left: 0.2549, right: 0.71, top: 0.1523, bottom: 0.9365 } as const;

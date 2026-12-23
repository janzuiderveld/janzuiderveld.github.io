import type { ImgHTMLAttributes } from 'react';

type PhotoImageProps = ImgHTMLAttributes<HTMLImageElement> & { webpSrc?: string };

// Safari before version 14 cannot show WebP and loads `src` instead.
const PhotoImage = ({ webpSrc, ...image }: PhotoImageProps) => (
  webpSrc
    ? <picture><source srcSet={webpSrc} type="image/webp" /><img {...image} /></picture>
    : <img {...image} />
);

export default PhotoImage;

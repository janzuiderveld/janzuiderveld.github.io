import { useLayoutEffect, useRef } from 'react';
import type { ImgHTMLAttributes } from 'react';

type PhotoImageProps = ImgHTMLAttributes<HTMLImageElement> & { webpSrc?: string };

// Safari before version 14 cannot show WebP and loads `src` instead. Two browsers
// would download it for nothing: Safari when `src` is set before the element is
// inside <picture>, as React does, and Firefox when it takes a removed <picture>
// apart. So the image has a `src` only while it is on the page.
const WebpImage = ({ webpSrc, src, ...image }: PhotoImageProps) => {
  const imageRef = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    if (src) imageRef.current?.setAttribute('src', src);
    else imageRef.current?.removeAttribute('src');
  }, [src]);

  useLayoutEffect(() => {
    const image = imageRef.current;
    return () => image?.removeAttribute('src');
  }, []);

  return <picture><source srcSet={webpSrc} type="image/webp" /><img {...image} ref={imageRef} /></picture>;
};

const PhotoImage = ({ webpSrc, ...image }: PhotoImageProps) => (
  webpSrc ? <WebpImage webpSrc={webpSrc} {...image} /> : <img {...image} />
);

export default PhotoImage;

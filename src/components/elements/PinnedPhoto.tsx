import { useCallback, useState, type ReactNode } from "react";

/** Keep annotations in image coordinates, including when a wide photo is letterboxed. */
export function PinnedPhoto({ src, alt, children }: {
  src: string;
  alt: string;
  children: ReactNode;
}) {
  const [ratio, setRatio] = useState<number>();
  const measure = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalHeight > 0) setRatio(image.naturalWidth / image.naturalHeight);
  }, []);
  return (
    <div className="fc-pinned-photo">
      <img ref={measure} src={src} alt={alt} className="fc-img" draggable={false}
        onLoad={({ currentTarget }) => measure(currentTarget)} />
      <div className="fc-pin-plane" style={ratio ? {
        width: `min(100cqw, ${ratio * 100}cqh)`,
        aspectRatio: ratio,
      } : undefined}>
        {children}
      </div>
    </div>
  );
}

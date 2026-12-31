import { useId, useLayoutEffect, useRef } from "react";

// Only these repository-owned drawings share the 3-column convention. A URL
// from a board or upload must never be parsed or inserted into the document.
const plates = import.meta.glob<string>("../../../public/samples/{01,02,04,05,10}/technical.svg", {
  eager: true, query: "?raw", import: "default",
});

export function TechnicalFlat({ src, alt, className, front = false }: {
  src: string; alt: string; className: string; front?: boolean;
}) {
  const group = useRef<SVGGElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const source = plates["../../../public" + src];
  useLayoutEffect(() => {
    const host = group.current;
    if (!source || !host) return;
    const root = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
    if (front) {
      for (const column of root.querySelectorAll("g[transform]")) {
        if (/^translate\((300|450|600|750)\b/.test(column.getAttribute("transform")!)) column.remove();
      }
    }
    // Each option can appear on the canvas multiple times. Keep all paint
    // servers and references local to this instance.
    for (const el of root.querySelectorAll("[id]")) el.id = uid + "-" + el.id;
    for (const el of root.querySelectorAll("[href],[fill]")) {
      for (const attr of ["href", "fill"]) {
        const value = el.getAttribute(attr);
        if (value?.startsWith("url(#") || (attr === "href" && value?.startsWith("#")))
          el.setAttribute(attr, value.replace("#", "#" + uid + "-"));
      }
    }
    const art = document.createElementNS("http://www.w3.org/2000/svg", "g");
    for (const attr of ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"]) {
      if (root.hasAttribute(attr)) art.setAttribute(attr, root.getAttribute(attr)!);
    }
    art.append(...Array.from(root.children));
    host.replaceChildren(art);
    const {x, y, width, height} = host.getBBox();
    if (width && height) host.ownerSVGElement!.setAttribute("viewBox", [x-6, y-6, width+12, height+12].join(" "));
  }, [source, uid, front]);

  if (!source) return <img src={src} alt={alt} className={className} draggable={false}/>;
  return <svg role="img" aria-label={alt} className={className} preserveAspectRatio="xMidYMid meet"
    viewBox={front ? "0 0 300 350" : "0 0 900 350"} data-technical-view={front ? "front" : "all"}>
    <g ref={group} data-part-kind="original"/>
  </svg>;
}

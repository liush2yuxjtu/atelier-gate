import { useId, useLayoutEffect, useRef } from "react";
import { useI18n } from "../../lib/i18n";

// Only these repository-owned drawings share the 3-column convention. A URL
// from a board or upload must never be parsed or inserted into the document.
const plates = import.meta.glob<string>("../../../public/samples/{01,02,04,05,10}/technical.svg", {
  eager: true, query: "?raw", import: "default",
});

export function isBundledTechnicalFlat(src: string) {
  return Object.prototype.hasOwnProperty.call(plates, "../../../public" + src);
}

export function TechnicalFlat({ src, alt, className, front = false }: {
  src: string; alt: string; className: string; front?: boolean;
}) {
  const { t } = useI18n();
  const inferredSide = !front && src === "/samples/10/technical.svg";
  const provenance = t("road.views.inferredSide");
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
    if (inferredSide) {
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", "750");
      label.setAttribute("y", "347");
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("font-size", "18");
      label.setAttribute("fill", "currentColor");
      label.setAttribute("stroke", "none");
      label.setAttribute("data-inferred-view", "side");
      label.textContent = provenance;
      art.append(label);
    }
    host.replaceChildren(art);
    const {x, y, width, height} = host.getBBox();
    if (width && height) host.ownerSVGElement!.setAttribute("viewBox", [x-6, y-6, width+12, height+12].join(" "));
  }, [source, uid, front, inferredSide, provenance]);

  if (!source) return <img src={src} alt={alt} className={className} draggable={false}/>;
  return <svg role="img" aria-label={inferredSide ? alt + " · " + provenance : alt} className={className} preserveAspectRatio="xMidYMid meet"
    viewBox={front ? "0 0 300 350" : "0 0 900 350"} data-technical-view={front ? "front" : "all"}>
    <g ref={group} data-part-kind="original"/>
  </svg>;
}

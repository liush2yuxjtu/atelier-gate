// Evaluate on the open 5 mm elastic cuff card, at the default camera angle.
// An invalid GPU bind group can leave a non-empty, straight tube on every canvas.
(() => {
  const stage = document.querySelector('[data-local-3d-zone="elastic-cuff"][data-local-3d-mode="gpu-5mm"]');
  if (!stage) throw new Error("Open the 5 mm elastic cuff card");
  const tiles = [...stage.closest("[data-local-3d-card]").querySelectorAll("[data-local-3d-sweep] img")];
  if (tiles.length !== 4 || tiles.some(img => !img.naturalWidth)) throw new Error("Incomplete cuff sweep");

  function checkSilhouette(canvas) {
    const { width, height } = canvas;
    const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    const rows = [];
    for (let y = 0; y < height; y++) {
      let left = width, right = -1;
      for (let x = 0; x < width; x++) {
        const offset = 4 * (y * width + x);
        // Separate cloth from the warm white backing and its faint shadow.
        if (pixels[offset + 3] > 128 && pixels[offset + 1] < 210) {
          left = Math.min(left, x);
          right = x;
        }
      }
      if (right - left > width * 0.045) rows.push(right - left + 1);
    }
    if (rows.length < height * 0.45) throw new Error("Missing cuff silhouette");
    const region = (a, b) => rows.slice(Math.floor(a * rows.length), Math.floor(b * rows.length));
    const sleeve = Math.max(...region(0.48, 0.74));
    const band = Math.min(...region(0.76, 0.87));
    const edge = Math.max(...region(0.88, 0.97));
    if (band >= sleeve * 0.85 || edge <= band * 1.1) throw new Error("Missing cuff contraction or flare");
    return { sleeve, band, edge };
  }

  const hero = checkSilhouette(stage.querySelector("canvas"));
  const sweep = tiles.map(img => {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    return { ratio: img.closest("[data-local-3d-sweep]").getAttribute("data-local-3d-sweep"), ...checkSilhouette(canvas) };
  });
  if (sweep[3].sleeve <= sweep[0].sleeve) throw new Error("Cuff sweep did not expand");
  return { ratio: stage.getAttribute("data-local-3d-ratio"), hero, sweep };
})()

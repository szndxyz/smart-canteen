// Turn an uploaded image file into a small data URL (WebP or JPEG).
// The API stores uploads in D1, so the data URL must stay below ~84,000 chars
// (about 63 KB of image bytes; the server accepts up to 65,000 bytes).

const MAX_CHARS = 84000;
const ACCEPTED = /^image\/(png|jpeg|webp)$/i;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image. Try another file."));
    };
    img.src = url;
  });
}

export async function compressImageFile(file: File): Promise<string> {
  if (!ACCEPTED.test(file.type)) {
    throw new Error("Upload a PNG, JPEG or WebP image.");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("That image is too large. Choose one under 15 MB.");
  }
  const img = await loadImage(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) throw new Error("Could not read that image. Try another file.");

  const canvas = document.createElement("canvas");
  let maxSide = 720;
  let quality = 0.85;

  for (let attempt = 0; attempt < 14; attempt++) {
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser cannot process images.");
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    let url = canvas.toDataURL("image/webp", quality);
    if (!url.startsWith("data:image/webp")) {
      // This browser cannot encode WebP: use JPEG on a white background.
      canvas.width = w;
      canvas.height = h;
      const jpegCtx = canvas.getContext("2d");
      if (!jpegCtx) throw new Error("Your browser cannot process images.");
      jpegCtx.fillStyle = "#ffffff";
      jpegCtx.fillRect(0, 0, w, h);
      jpegCtx.drawImage(img, 0, 0, w, h);
      url = canvas.toDataURL("image/jpeg", quality);
    }

    if (url.length <= MAX_CHARS) return url;
    if (quality > 0.45) {
      quality = Math.max(0.4, quality - 0.12);
    } else {
      maxSide = Math.max(96, Math.round(maxSide * 0.75));
    }
  }
  throw new Error("That image is too large. Choose a smaller image.");
}

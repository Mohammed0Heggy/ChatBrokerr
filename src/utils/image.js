// Chat Broker — the picture, before it leaves the phone.
//
// A phone camera writes 4–8 MB for one photo, and the site then serves that
// same file back to every visitor. Resizing it to a sensible longest side and
// re-encoding it as JPEG keeps it looking the same on a screen and takes most
// of the weight out of it — smaller uploads, smaller storage, smaller egress.
//
// Anything the browser cannot decode is returned untouched, so a format we do
// not handle is never lost: HEIC on a desktop, an animated GIF, an SVG.

const DEFAULT_MAX_SIDE = 1600;
const DEFAULT_QUALITY = 0.82;

const isImage = (file) =>
  Boolean(file && typeof file.type === "string" && /^image\//.test(file.type));

const nameWith = (file, extension) => {
  const base = String(file.name || "image").replace(/\.[^.]+$/, "") || "image";
  return `${base}.${extension}`;
};

const asFile = (blob, name) => {
  try {
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } catch (err) {
    // An old browser without the File constructor: the upload only reads
    // `name`, `type` and `size`, so a decorated Blob is enough.
    const wrapped = blob;
    wrapped.name = name;
    wrapped.type = "image/jpeg";
    return wrapped;
  }
};

export const compressImage = async (file, options = {}) => {
  if (!isImage(file)) return file;
  // An animation would lose its frames, and an SVG has no pixels to re-encode.
  if (file.type === "image/gif" || file.type === "image/svg+xml") return file;
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return file;
  }

  const maxSide = Number(options.maxSide) || DEFAULT_MAX_SIDE;
  const quality = Number(options.quality) || DEFAULT_QUALITY;

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (err) {
    return file;
  }

  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    if (bitmap.close) bitmap.close();
    return file;
  }

  // JPEG has no transparency; white is what a photo expects where a PNG would
  // have shown nothing.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  if (bitmap.close) bitmap.close();

  const blob = await new Promise((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", quality);
  });
  if (!blob) return file;

  // A picture that was already small and already JPEG can come out bigger.
  // Keeping the original is always safe: it is the file the person picked.
  if (blob.size >= Number(file.size || 0)) return file;

  return asFile(blob, nameWith(file, "jpg"));
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 12 * 1024 * 1024;
export const MAX_IMAGES = 4;
export const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const ACCEPTED_MEDIA_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "video/mp4",
  "video/webm",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/webm",
];
export const ACCEPTED_MEDIA_ACCEPT =
  "image/png,image/jpeg,image/webp,application/pdf,video/mp4,video/webm,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/webm,.pdf,.png,.jpg,.jpeg,.webp,.mp4,.webm,.mp3,.wav,.m4a,.ogg";

export function validateImageFile(file, existingCount = 0) {
  if (!file) return "Choose an image file.";
  if (existingCount >= MAX_IMAGES) return `Attach at most ${MAX_IMAGES} images.`;
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return "Only PNG, JPEG and WebP images are supported.";
  if (file.size > MAX_IMAGE_BYTES) return "Each image must be 5 MB or smaller.";
  if (file.size === 0) return "That image file is empty.";
  return "";
}

export function validateMediaFile(file, existingCount = 0) {
  if (!file) return "Choose a PDF, image, video or audio file.";
  if (existingCount >= MAX_IMAGES) return `Attach at most ${MAX_IMAGES} files.`;
  const type = String(file.type || "").toLowerCase();
  const ext = String(file.name || "").toLowerCase().split(".").pop();
  const validExt = ["png", "jpg", "jpeg", "webp", "pdf", "mp4", "webm", "mp3", "wav", "m4a", "ogg"].includes(ext);
  if (!ACCEPTED_MEDIA_TYPES.includes(type) && !validExt) {
    return "Only PNG, JPEG, WebP images, PDF documents, MP4/WebM video, and MP3/WAV/OGG/M4A audio are supported.";
  }
  if (file.size > MAX_MEDIA_BYTES) return "Each file must be 12 MB or smaller.";
  if (file.size === 0) return "That file is empty.";
  return "";
}

export function isPdfMime(mime) {
  return String(mime || "").toLowerCase() === "application/pdf";
}

export function isImageMime(mime) {
  return String(mime || "").toLowerCase().startsWith("image/");
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Browser screen capture via getDisplayMedia. The browser always asks the user which screen,
 * window or tab to share and shows its own sharing indicator. Frames stay in memory and are
 * never written to disk.
 */
export const MAX_EDGE = 1800;

export function isCaptureSupported() {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
}

async function frameFromStream(stream: MediaStream): Promise<string> {
  const video = document.createElement("video");
  video.srcObject = stream;
  video.muted = true;
  await video.play();
  await new Promise((r) => setTimeout(r, 120)); // let the first real frame arrive
  const scale = Math.min(1, MAX_EDGE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
  video.pause();
  video.srcObject = null;
  return canvas.toDataURL("image/jpeg", 0.88);
}

/** One-shot capture: ask, grab a frame, stop sharing immediately. */
export async function captureOnce(): Promise<string> {
  if (!isCaptureSupported()) throw new Error("This browser doesn't support screen capture. Upload or paste a screenshot instead.");
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  try { return await frameFromStream(stream); } finally { stream.getTracks().forEach((t) => t.stop()); }
}

/** Continuous capture session (opt-in). Call stop() to end sharing. */
export async function startCaptureSession(onEnded: () => void) {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  stream.getVideoTracks()[0].addEventListener("ended", onEnded);
  return {
    grab: () => frameFromStream(stream),
    stop: () => stream.getTracks().forEach((t) => t.stop()),
  };
}

export async function cropDataUrl(dataUrl: string, rect: { x: number; y: number; w: number; h: number }): Promise<string> {
  const img = await loadImage(dataUrl);
  const sx = rect.x * img.naturalWidth, sy = rect.y * img.naturalHeight, sw = rect.w * img.naturalWidth, sh = rect.h * img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw));
  canvas.height = Math.max(1, Math.round(sh));
  canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

/** Read an uploaded/pasted image file, downscaled to keep requests small. */
export async function fileToDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("Use a PNG, JPEG, WebP or GIF image.");
  if (file.size > 20 * 1024 * 1024) throw new Error("That image is larger than 20 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.9);
  } finally { URL.revokeObjectURL(url); }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that image."));
    img.src = src;
  });
}

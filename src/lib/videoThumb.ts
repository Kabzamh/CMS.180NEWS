/**
 * Generate a thumbnail frame from a video file by capturing a frame
 * with a hidden <video> element and drawing it to a canvas.
 * Returns a JPEG data URL. Falls back to null if the video can't be decoded.
 */
export async function generateVideoThumb(file: File): Promise<string | null> {
  if (!file.type.startsWith('video/')) return null;
  const WIDTH = 480;
  const seekTime = 0.5;
  return new Promise<string | null>((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata'; video.muted = true; video.playsInline = true;
    video.src = url;
    let settled = false;
    const cleanup = () => { URL.revokeObjectURL(url); video.removeAttribute('src'); video.load(); };
    const fail = () => { if (settled) return; settled = true; cleanup(); resolve(null); };
    const timeout = setTimeout(fail, 10000);
    video.onloadeddata = () => { try { video.currentTime = Math.min(seekTime, (video.duration || seekTime) * 0.1); } catch { fail(); } };
    video.onseeked = () => {
      clearTimeout(timeout);
      if (settled) return;
      try {
        const canvas = document.createElement('canvas');
        const ratio = video.videoHeight / video.videoWidth || 0.5625;
        canvas.width = WIDTH; canvas.height = Math.round(WIDTH * ratio);
        const ctx = canvas.getContext('2d');
        if (!ctx) { fail(); return; }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        settled = true; cleanup(); resolve(dataUrl);
      } catch { fail(); }
    };
    video.onerror = () => { clearTimeout(timeout); fail(); };
  });
}

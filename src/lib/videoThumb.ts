/**
 * Generate a thumbnail frame from a video file by capturing a frame
 * with a hidden <video> element and drawing it to a canvas.
 * Returns a Blob (JPEG) to upload as a real file. Falls back to null if
 * the video can't be decoded.
 */
export async function generateVideoThumb(file: File): Promise<Blob | null> {
  // Only attempt for video files
  if (!file.type.startsWith('video/')) return null;

  const url = URL.createObjectURL(file);
  try {
    return await captureVideoFrame(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The same frame capture straight from a file already in storage — used to
 * give older video clips (saved before their still was captured) a
 * thumbnail when the story is opened in the editor.
 */
export async function generateVideoThumbFromUrl(src: string): Promise<Blob | null> {
  if (!/^https?:\/\//i.test(src)) return null;
  return captureVideoFrame(src);
}

async function captureVideoFrame(src: string): Promise<Blob | null> {
  // Use a modest resolution for the thumbnail
  const WIDTH = 480;
  const seekTime = 0.5; // seek to 0.5 seconds in for a representative frame

  return new Promise<Blob | null>((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    // Remote frames must be CORS-clean or the canvas cannot be read.
    video.crossOrigin = 'anonymous';
    video.src = src;

    let settled = false;
    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };

    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    };

    // Safety: don't wait forever
    const timeout = setTimeout(fail, 10000);

    video.onloadeddata = () => {
      // Seek to a frame early in the video
      try {
        video.currentTime = Math.min(seekTime, (video.duration || seekTime) * 0.1);
      } catch {
        fail();
      }
    };

    video.onseeked = () => {
      clearTimeout(timeout);
      if (settled) return;
      try {
        const canvas = document.createElement('canvas');
        const ratio = video.videoHeight / video.videoWidth || 0.5625;
        canvas.width = WIDTH;
        canvas.height = Math.round(WIDTH * ratio);
        const ctx = canvas.getContext('2d');
        if (!ctx) { fail(); return; }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(blob);
        }, 'image/jpeg', 0.8);
      } catch {
        fail();
      }
    };

    video.onerror = () => {
      clearTimeout(timeout);
      fail();
    };
  });
}

const videoUrl = `${import.meta.env.BASE_URL}animations/big-bang.mp4`;
const playbackTimeoutMs = 15000;

export function playBigBang(video: HTMLVideoElement, onComplete: () => void) {
  let active = true;
  const finish = () => {
    if (!active) return;
    active = false;
    onComplete();
  };

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const timer = window.setTimeout(finish, 0);
    return () => window.clearTimeout(timer);
  }

  const timer = window.setTimeout(finish, playbackTimeoutMs);
  video.addEventListener('ended', finish);
  video.addEventListener('error', finish);
  video.muted = true;
  video.playsInline = true;
  video.src = videoUrl;
  void video.play().catch(finish);

  return () => {
    active = false;
    window.clearTimeout(timer);
    video.removeEventListener('ended', finish);
    video.removeEventListener('error', finish);
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
}

export function bindPlayback(
  video: HTMLVideoElement,
  onTime: (timeMs: number) => void,
): () => void {
  let frame = 0;
  const tick = () => {
    onTime(video.currentTime * 1000);
    frame = window.requestAnimationFrame(tick);
  };
  frame = window.requestAnimationFrame(tick);

  const onSeek = () => onTime(video.currentTime * 1000);
  video.addEventListener('seeked', onSeek);
  video.addEventListener('timeupdate', onSeek);
  video.addEventListener('play', onSeek);
  video.addEventListener('pause', onSeek);

  return () => {
    window.cancelAnimationFrame(frame);
    video.removeEventListener('seeked', onSeek);
    video.removeEventListener('timeupdate', onSeek);
    video.removeEventListener('play', onSeek);
    video.removeEventListener('pause', onSeek);
  };
}

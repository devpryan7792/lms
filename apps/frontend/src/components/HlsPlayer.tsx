'use client';

/**
 * HLS video player.
 *
 * Behaviour:
 *   - Safari can play HLS natively → just set <video src>.
 *   - Everything else uses hls.js with the playlist URL we proxy
 *     through /api/lessons/:id/playlist.m3u8 (segments are presigned
 *     by the backend, regenerated per request — never cached, per
 *     AGENTS.md).
 *   - Reports progress to the parent via onProgress (called at most
 *     every `progressIntervalMs`).
 *   - Seeks to `startSeconds` on first play so a returning student
 *     resumes where they left off.
 */
import { useEffect, useRef } from 'react';

interface HlsPlayerProps {
  src: string;
  startSeconds?: number;
  progressIntervalMs?: number;
  onProgress?: (watchedSeconds: number, durationSeconds: number) => void;
  onEnded?: () => void;
  poster?: string | null;
}

export function HlsPlayer({
  src,
  startSeconds = 0,
  progressIntervalMs = 5000,
  onProgress,
  onEnded,
  poster,
}: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let hls: import('hls.js').default | null = null;
    let cancelled = false;
    let progressTimer: ReturnType<typeof setInterval> | null = null;

    const onLoaded = () => {
      if (startSeconds > 0 && Number.isFinite(video.duration)) {
        const target = Math.min(startSeconds, Math.max(0, video.duration - 1));
        if (target > 0) video.currentTime = target;
      }
    };
    video.addEventListener('loadedmetadata', onLoaded);

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
    } else {
      void import('hls.js').then(({ default: Hls }) => {
        if (cancelled) return;
        if (!Hls.isSupported()) {
          // Last-ditch fall back to direct <video src>; the browser
          // will most likely fail, but we tried.
          video.src = src;
          return;
        }
        hls = new Hls({ enableWorker: true, lowLatencyMode: false });
        hls.loadSource(src);
        hls.attachMedia(video);
      });
    }

    if (onProgress) {
      progressTimer = setInterval(() => {
        if (video.paused) return;
        const t = Math.floor(video.currentTime);
        const d = Math.floor(video.duration || 0);
        onProgress(t, d);
      }, progressIntervalMs);
    }

    const endedHandler = (): void => onEnded?.();
    video.addEventListener('ended', endedHandler);

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('ended', endedHandler);
      if (progressTimer) clearInterval(progressTimer);
      if (hls) {
        hls.destroy();
        hls = null;
      }
    };
    // We intentionally re-run if src changes (new lesson). startSeconds
    // changes always happen alongside src.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return (
    <video
      ref={videoRef}
      controls
      playsInline
      poster={poster ?? undefined}
      className="aspect-video w-full rounded-lg bg-black"
    />
  );
}

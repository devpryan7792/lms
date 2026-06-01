'use client';

/**
 * Direct-to-MinIO uploader.
 *
 * The backend hands us a presigned PUT URL; we send the file body
 * straight to MinIO with XMLHttpRequest so we get progress events
 * (the fetch API only gained ReadableStream uploads in late 2024 and
 * MinIO/older browsers can't always negotiate it).
 *
 * Used by VIDEO and PDF lesson types from the course editor.
 */
import { useRef, useState } from 'react';
import { cn } from '../lib/cn';
import { Button } from './Button';

type InitResponse = {
  uploadUrl: string;
  bucket: string;
  key: string;
  method: 'PUT';
  headers: Record<string, string>;
};

type UploaderKind = 'video' | 'pdf';

interface UploaderProps {
  lessonId: string;
  kind: UploaderKind;
  accept: string;
  onComplete?: () => void;
  className?: string;
}

const sizeLimitsBytes: Record<UploaderKind, number> = {
  video: 5 * 1024 ** 3, // 5 GiB
  pdf: 200 * 1024 ** 2, // 200 MiB
};

function fmtBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
}

export function Uploader({ lessonId, kind, accept, onComplete, className }: UploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>('');

  async function handleFile(file: File): Promise<void> {
    setError(null);
    setProgress(0);

    const limit = sizeLimitsBytes[kind];
    if (file.size > limit) {
      setError(`File too large (${fmtBytes(file.size)}). Max ${fmtBytes(limit)}.`);
      return;
    }

    setBusy(true);
    try {
      // 1. Ask backend for a presigned PUT URL.
      setStatus('Requesting upload URL…');
      const initBody =
        kind === 'video'
          ? {
              filename: file.name,
              contentType: file.type || 'video/mp4',
              sizeBytes: file.size,
            }
          : { filename: file.name, sizeBytes: file.size };

      const initRes = await fetch(`/api/proxy/uploads/lessons/${lessonId}/${kind}/init`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(initBody),
      });
      if (!initRes.ok) {
        const text = await initRes.text();
        throw new Error(`Init failed: ${initRes.status} ${text}`);
      }
      const init = (await initRes.json()) as InitResponse;

      // 2. PUT the file directly to MinIO with progress events.
      setStatus('Uploading…');
      await xhrPut(init.uploadUrl, file, init.headers, (pct) => setProgress(pct));

      // 3. Tell the backend we're done so it can enqueue processing.
      setStatus('Finalizing…');
      const completeRes = await fetch(
        `/api/proxy/uploads/lessons/${lessonId}/${kind}/complete`,
        { method: 'POST' },
      );
      if (!completeRes.ok) {
        const text = await completeRes.text();
        throw new Error(`Complete failed: ${completeRes.status} ${text}`);
      }
      setStatus(kind === 'video' ? 'Processing video…' : 'Done');
      setProgress(100);
      onComplete?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
        }}
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? 'Uploading…' : kind === 'video' ? 'Upload video' : 'Upload PDF'}
      </Button>
      {busy ? (
        <div className="flex flex-col gap-1">
          <div className="h-1.5 w-full overflow-hidden rounded bg-bg-base">
            <div
              className="h-full bg-accent transition-[width] duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-text-muted">
            {status} {progress > 0 && progress < 100 ? `(${progress}%)` : null}
          </p>
        </div>
      ) : null}
      {error ? <p className="text-xs text-danger-text">{error}</p> : null}
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────

function xhrPut(
  url: string,
  body: Blob,
  headers: Record<string, string>,
  onProgress: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      onProgress(Math.floor((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.ontimeout = () => reject(new Error('Upload timed out'));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`MinIO PUT ${xhr.status}: ${xhr.responseText.slice(0, 500)}`));
    };
    xhr.send(body);
  });
}

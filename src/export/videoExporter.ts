const PREFERRED_MIME_TYPES: ReadonlyArray<string> = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

function selectSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  for (const mime of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return undefined;
}

export function isVideoRecordingSupported(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (typeof MediaRecorder === 'undefined') {
    return false;
  }
  if (
    typeof HTMLCanvasElement === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    return false;
  }
  return true;
}

export function recordCanvasVideo(
  canvas: HTMLCanvasElement,
  durationSeconds: number,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  if (!isVideoRecordingSupported()) {
    return Promise.reject(
      new Error('WebM video recording is not supported in this browser.')
    );
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return Promise.reject(new Error('Recording duration must be greater than zero.'));
  }

  const totalMs = Math.max(100, Math.round(durationSeconds * 1000));
  const mimeType = selectSupportedMimeType();
  const stream = canvas.captureStream(30);

  let recorder: MediaRecorder;
  try {
    const options: MediaRecorderOptions = {
      videoBitsPerSecond: 6_000_000,
    };
    if (mimeType) {
      options.mimeType = mimeType;
    }
    recorder = new MediaRecorder(stream, options);
  } catch (error) {
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return Promise.reject(
      error instanceof Error ? error : new Error('Failed to start MediaRecorder.')
    );
  }

  return new Promise<Blob>((resolve, reject) => {
    const chunks: Blob[] = [];
    const startMs = performance.now();
    let settled = false;
    let progressTimer: number | null = null;
    let stopTimer: number | null = null;

    const cleanup = (): void => {
      if (progressTimer !== null) {
        window.clearInterval(progressTimer);
        progressTimer = null;
      }
      if (stopTimer !== null) {
        window.clearTimeout(stopTimer);
        stopTimer = null;
      }
      for (const track of stream.getTracks()) {
        track.stop();
      }
    };

    const fail = (err: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(err);
    };

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      fail(new Error('Video recording failed during encoding.'));
    };

    recorder.onstop = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (chunks.length === 0) {
        reject(new Error('No video frames were captured during recording.'));
        return;
      }
      onProgress?.(100);
      resolve(new Blob(chunks, { type: mimeType ?? 'video/webm' }));
    };

    onProgress?.(0);
    progressTimer = window.setInterval(() => {
      const elapsed = performance.now() - startMs;
      const pct = Math.min(99, Math.max(0, Math.round((elapsed / totalMs) * 100)));
      onProgress?.(pct);
    }, 50);

    stopTimer = window.setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    }, totalMs);

    try {
      recorder.start(100);
    } catch (error) {
      fail(
        error instanceof Error ? error : new Error('Unable to begin recording stream.')
      );
    }
  });
}

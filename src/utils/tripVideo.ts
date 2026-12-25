import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

const FPS = 30;
const BITRATE = 12_000_000;

export interface TripVideoOptions {
  width: number;
  height: number;
  /** Length in seconds. */
  duration: number;
  draw: (ctx: CanvasRenderingContext2D, seconds: number) => void;
  onProgress: (ratio: number) => void;
  signal: AbortSignal;
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d')! };
}

/** Lets the page breathe. Unlike a timer, this isn't slowed to once a second when the tab is in the background. */
const pause = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/** Waits until the encoder has taken a frame off its queue. The timer covers browsers without that event. */
const encoderMoved = (encoder: VideoEncoder) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(done, 20);
    function done() {
      clearTimeout(timer);
      encoder.removeEventListener('dequeue', done);
      resolve();
    }
    encoder.addEventListener('dequeue', done);
  });

/** An encoder that lost its hardware can go silent instead of failing. */
const PATIENCE = 6000;

/** Frame-exact MP4, usually faster than real time. Resolves null where H.264 encoding is missing. */
async function encodeMp4(o: TripVideoOptions): Promise<Blob | null> {
  if (!('VideoEncoder' in window)) return null;
  let config: VideoEncoderConfig | null = null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const candidate: VideoEncoderConfig = {
      codec,
      width: o.width,
      height: o.height,
      bitrate: BITRATE,
      framerate: FPS,
      avc: { format: 'avc' },
    };
    try {
      if ((await VideoEncoder.isConfigSupported(candidate)).supported) {
        config = candidate;
        break;
      }
    } catch {
      // Try the next profile
    }
  }
  if (!config) return null;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: o.width, height: o.height, frameRate: FPS },
    fastStart: 'in-memory',
  });
  let failure: Error | null = null;
  let lastOutput = 0;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      lastOutput = performance.now();
      muxer.addVideoChunk(chunk, meta);
    },
    error: (e) => {
      failure = e;
    },
  });
  encoder.configure(config);

  const { canvas, ctx } = makeCanvas(o.width, o.height);
  const frames = Math.round(o.duration * FPS);
  try {
    for (let i = 0; i < frames; i++) {
      o.signal.throwIfAborted();
      if (failure) throw failure;
      o.draw(ctx, i / FPS);
      if (ctx.isContextLost?.()) throw new Error('The phone dropped the drawing');
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1e6) / FPS),
        duration: Math.round(1e6 / FPS),
      });
      encoder.encode(frame, { keyFrame: i % 60 === 0 });
      frame.close();
      const waitingSince = performance.now();
      while (encoder.encodeQueueSize > 6 && !failure) {
        await encoderMoved(encoder);
        o.signal.throwIfAborted();
        if (performance.now() - Math.max(waitingSince, lastOutput) > PATIENCE) throw new Error('The encoder stopped');
      }
      if (i % 4 === 0) o.onProgress(i / frames);
      await pause();
    }
    let finished = false;
    const flushed = encoder.flush().then(() => {
      finished = true;
    });
    flushed.catch(() => {}); // Reported by the race below
    const flushingSince = performance.now();
    while (!finished) {
      await Promise.race([flushed, new Promise((resolve) => setTimeout(resolve, 250))]);
      o.signal.throwIfAborted();
      if (!finished && performance.now() - Math.max(flushingSince, lastOutput) > PATIENCE) throw new Error('The encoder stopped');
    }
    if (failure) throw failure;
    muxer.finalize();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  return new Blob([target.buffer], { type: 'video/mp4' });
}

/** Fallback for older browsers: films the canvas in real time. */
async function recordCanvas(o: TripVideoOptions): Promise<Blob | null> {
  if (!('MediaRecorder' in window)) return null;
  const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) =>
    MediaRecorder.isTypeSupported(t)
  );
  if (!type) return null;

  const { canvas, ctx } = makeCanvas(o.width, o.height);
  o.draw(ctx, 0);
  const recorder = new MediaRecorder(canvas.captureStream(FPS), {
    mimeType: type,
    videoBitsPerSecond: BITRATE,
  });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  const stopped = new Promise((resolve) => {
    recorder.onstop = resolve;
  });
  recorder.start();
  const startedAt = performance.now();
  await new Promise<void>((resolve) => {
    const step = () => {
      const t = (performance.now() - startedAt) / 1000;
      if (o.signal.aborted || t >= o.duration) return resolve();
      o.draw(ctx, t);
      o.onProgress(t / o.duration);
      requestAnimationFrame(step);
    };
    step();
  });
  recorder.stop();
  await stopped;
  o.signal.throwIfAborted();
  return new Blob(parts, { type: type.split(';')[0] });
}

export async function renderTripVideo(options: TripVideoOptions): Promise<Blob | null> {
  // Switching apps can stop the encoder, and a second try then works
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const mp4 = await encodeMp4(options);
      if (mp4) return mp4;
      break;
    } catch (err) {
      if (options.signal.aborted) throw err;
      console.error('MP4 encoding failed', err);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  return recordCanvas(options);
}

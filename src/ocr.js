const asset = (path) => chrome.runtime.getURL(`vendor/ocr/${path}`);
let workerPromise;
let queue = Promise.resolve();

async function recognize(source) {
  const url = new URL(source);
  const gmailProxy = url.protocol === 'https:' && /^ci\d+\.googleusercontent\.com$/.test(url.hostname)
    && url.pathname.startsWith('/proxy/');
  if (!gmailProxy && !/^data:image\/(?:png|jpeg|gif|webp|bmp|x-ms-bmp);base64,/i.test(source)) {
    throw new Error('Unsupported image source');
  }
  const response = await fetch(url, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Image unavailable');
  const blob = await response.blob();
  if (blob.size > 16 * 1024 * 1024) throw new Error('Image too large');
  const bitmap = await createImageBitmap(blob);
  let png;
  try {
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    png = await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bitmap.close();
  }
  workerPromise ??= Tesseract.createWorker('eng', 1, {
    workerPath: asset('worker.min.js'),
    corePath: asset(''),
    langPath: asset('').slice(0, -1),
    workerBlobURL: false,
    errorHandler: () => {},
  }).catch((error) => {
    workerPromise = undefined;
    throw error;
  });
  const worker = await workerPromise;
  const { data } = await worker.recognize(png);
  return data.text.trim();
}

chrome.runtime.onMessage.addListener((request, _sender, respond) => {
  if (request.type !== 'run-local-ocr') return;
  const job = queue.then(() => recognize(request.source));
  queue = job.catch(() => {});
  job.then((text) => respond({ text }), () => respond({ unavailable: true }));
  return true;
});

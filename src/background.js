const documentPath = 'src/ocr.html';
let openingDocument;

async function openOcrDocument() {
  if (!openingDocument) {
    openingDocument = (async () => {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [chrome.runtime.getURL(documentPath)],
      });
      if (!contexts.length) {
        await chrome.offscreen.createDocument({
          url: documentPath,
          reasons: ['WORKERS'],
          justification: 'Read text from Gmail images locally in an OCR worker.',
        });
      }
    })().finally(() => { openingDocument = undefined; });
  }
  await openingDocument;
}

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (request.type !== 'gmail-image-ocr' || !sender.url?.startsWith('https://mail.google.com/mail/')) return;

  openOcrDocument()
    .then(() => chrome.runtime.sendMessage({ type: 'run-local-ocr', source: request.source }))
    .then(respond, () => respond({ unavailable: true }));
  return true;
});

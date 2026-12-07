(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const TRAILING_BOUNDARY_SELECTOR = '.gmail_signature, [data-smartmail="gmail_signature"], .gmail_quote, .HOEnZb, .a6S, .ajR, table';

  const STATE_ICONS = {
    idle: [
      ['rect', { x: '5.5', y: '2.25', width: '8', height: '9.5', rx: '1.75' }],
      ['path', { d: 'M3.5 5.25V12.5C3.5 13.4665 4.2835 14.25 5.25 14.25H10.5' }],
    ],
    copying: [
      ['circle', { cx: '8', cy: '8', r: '5.5', opacity: '0.28' }],
      ['path', { d: 'M8 2.5A5.5 5.5 0 0 1 13.5 8', class: 'gmail-copy-button__spinner' }],
    ],
    copied: [
      ['path', { d: 'M3.25 8.5L6.5 11.75L12.75 4.5' }],
    ],
    empty: [
      ['circle', { cx: '8', cy: '8', r: '5.75' }],
      ['path', { d: 'M5.5 8H10.5' }],
    ],
    error: [
      ['circle', { cx: '8', cy: '8', r: '5.75' }],
      ['path', { d: 'M8 5.25V8.5' }],
      ['circle', { cx: '8', cy: '10.85', r: '0.75', fill: 'currentColor', stroke: 'none' }],
    ],
  };

  function renderIcon(state) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of STATE_ICONS[state] || STATE_ICONS.idle) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attrs)) {
        node.setAttribute(key, value);
      }
      svg.appendChild(node);
    }
    return svg;
  }

  const statusRegion = document.createElement('span');
  statusRegion.className = 'gmail-conversation-copy-status';
  statusRegion.setAttribute('role', 'status');
  statusRegion.setAttribute('aria-live', 'polite');

  function createCopyButton({ className, idleLabel, title, copyingAnnouncement, onCopy }) {
    const button = document.createElement('button');
    button.className = className;
    button.type = 'button';
    button.title = title;
    button.dataset.state = 'idle';

    const iconSlot = document.createElement('span');
    iconSlot.className = 'gmail-copy-button__icon';
    iconSlot.setAttribute('aria-hidden', 'true');
    iconSlot.appendChild(renderIcon('idle'));

    const labelSlot = document.createElement('span');
    labelSlot.className = 'gmail-copy-button__label';
    labelSlot.textContent = idleLabel;

    button.append(iconSlot, labelSlot);

    let resetTimer;

    function setState(state, label, announcement) {
      button.dataset.state = state;
      button.setAttribute('aria-busy', state === 'copying' ? 'true' : 'false');
      iconSlot.replaceChildren(renderIcon(state));
      labelSlot.textContent = label;
      if (announcement !== undefined) {
        statusRegion.textContent = announcement;
      }
    }

    function resetIfIdleReady() {
      if (!button.disabled && button.dataset.state !== 'idle') {
        clearTimeout(resetTimer);
        setState('idle', idleLabel, '');
      }
    }

    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      clearTimeout(resetTimer);
      button.disabled = true;
      setState('copying', 'Copying…', copyingAnnouncement);
      let resetDelay = 2200;
      try {
        const result = await onCopy();
        if (!result.copied) {
          setState('empty', 'Nothing to Copy', result.announcement);
        } else {
          setState('copied', 'Copied', result.announcement);
        }
      } catch (error) {
        console.error('Could not copy email content:', error);
        resetDelay = 3500;
        setState('error', 'Unable to Copy', 'Unable to copy');
      } finally {
        button.disabled = false;
      }

      resetTimer = setTimeout(() => {
        setState('idle', idleLabel, '');
      }, resetDelay);
    });

    return { button, resetIfIdleReady };
  }

  function visibleMessages() {
    // Gmail renders expanded message bodies with these classes. Its interface
    // can change, so keep message extraction isolated for future refinement.
    return Array.from(document.querySelectorAll('.a3s.aiL'))
      .filter((message) => message.getClientRects().length > 0);
  }

  function isSignatureTable(element) {
    return element.tagName === 'TABLE'
      && Boolean(element.querySelector('a[href^="mailto:"]'))
      && Boolean(element.querySelector('a[href^="tel:"]'));
  }

  function findTrailingBoundary(body) {
    for (const element of body.querySelectorAll(TRAILING_BOUNDARY_SELECTOR)) {
      if (element.closest('.gmail-email-copy-row')) continue;
      if (element.tagName === 'TABLE' && !isSignatureTable(element)) continue;
      const anchor = element.classList.contains('ajR')
        ? (element.closest('.yj6qo, .ajU') || element)
        : element;
      if (anchor.parentNode && body.contains(anchor)) return anchor;
    }
    return null;
  }

  async function readImage(image) {
    try {
      let source = image.currentSrc || image.src;
      const url = new URL(source);
      if (url.origin === location.origin && url.pathname.startsWith('/mail/')) {
        const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) return '[Inline image]';
        const blob = await response.blob();
        if (blob.size > 16 * 1024 * 1024 || !blob.type.startsWith('image/')) return '[Inline image]';
        source = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
      }
      const result = await chrome.runtime.sendMessage({ type: 'gmail-image-ocr', source });
      if (result?.text) return `[Text from inline image]\n${result.text}\n[End of image text]`;
    } catch {
      // The rest of the thread can still be copied if an image is unavailable.
    }
    return '[Inline image]';
  }

  function prepareMessage(body, { includeSender = true, includeMetadata = true } = {}) {
    const message = body.closest('.adn[data-message-id]') || body.closest('.adn, .gs');
    const senderEl = includeSender ? message?.querySelector('.gD') : null;
    const sender = (senderEl?.getAttribute('name') || senderEl?.textContent)?.trim() || '';
    const date = includeMetadata ? message?.querySelector('.g3[title]')?.getAttribute('title')?.trim() : '';
    // Clone so the cleanup never changes the email displayed in Gmail.
    const cleanBody = body.cloneNode(true);
    const originals = Array.from(body.querySelectorAll('img'));
    const originalByClone = new Map(Array.from(cleanBody.querySelectorAll('img'), (image, index) => [image, originals[index]]));
    cleanBody.querySelectorAll('.gmail-email-copy-row, .gmail_signature, .gmail_quote, .HOEnZb, .a6S, [data-smartmail="gmail_signature"]').forEach((element) => element.remove());
    // Some signatures are tables without Gmail's signature class.
    cleanBody.querySelectorAll('table').forEach((table) => {
      if (isSignatureTable(table)) table.remove();
    });
    const images = [];
    const tokenPrefix = `GMAILOCR${crypto.randomUUID()}_`;
    cleanBody.querySelectorAll('img').forEach((image) => {
      const original = originalByClone.get(image);
      const width = Number(image.getAttribute('width'));
      const height = Number(image.getAttribute('height'));
      const source = original.currentSrc || original.src;
      if ((width && width <= 1) || (height && height <= 1) || /\/mail-sig\//i.test(source)) {
        image.remove();
      } else {
        const placeholder = document.createElement('span');
        placeholder.textContent = `${tokenPrefix}${images.length}_`;
        image.replaceWith(placeholder);
        images.push(original);
      }
    });
    // innerText needs a rendered element to preserve line breaks.
    cleanBody.style.cssText = 'position:fixed;left:-10000px;top:0;width:600px;opacity:0;pointer-events:none';
    document.body.appendChild(cleanBody);
    let text = cleanBody.innerText.replace(/\u00a0/g, ' ').replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n').trim();
    cleanBody.remove();
    // Some mail clients insert prior messages as plain text, without quote markup.
    text = text.split(/^\s*-{2,}\s*Original Message\s*-{2,}\s*$/im)[0].trim();
    let attachmentText = '';
    if (includeMetadata) {
      const attachments = Array.from(message?.querySelectorAll('.aQH .aV3') || [])
        .map((element) => element.textContent.trim()).filter(Boolean);
      attachmentText = [...new Set(attachments)].map((name) => `[Attachment: ${name}]`).join('\n');
    }
    const header = [
      sender && (text || includeMetadata) ? `From: ${sender}` : '',
      date ? `Date: ${date}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const bodyAndAttachments = [text, attachmentText].filter(Boolean).join('\n');
    const formatted = [header, bodyAndAttachments]
      .filter(Boolean)
      .join('\n\n');
    return { formatted, images, tokenPrefix };
  }

  async function recognizeMessageImages({ formatted, images, tokenPrefix }) {
    const placeholders = new RegExp(`${tokenPrefix}(\\d+)_`, 'g');
    let result = '';
    let previousEnd = 0;
    for (const match of formatted.matchAll(placeholders)) {
      result += formatted.slice(previousEnd, match.index) + await readImage(images[Number(match[1])]);
      previousEnd = match.index + match[0].length;
    }
    return result + formatted.slice(previousEnd);
  }

  function expandAllButton() {
    return Array.from(document.querySelectorAll('button[aria-label="Expand all"]'))
      .find((element) => element.getClientRects().length > 0);
  }

  async function expandConversation() {
    const expand = expandAllButton();
    if (!expand) return;

    expand.click();
    // Wait for Gmail to switch the control and finish rendering message bodies.
    const deadline = Date.now() + 10000;
    let previous = '';
    let stableSince = Date.now();
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const messages = visibleMessages();
      const snapshot = messages.map((message) => message.innerText).join('\n');
      if (snapshot !== previous) {
        previous = snapshot;
        stableSince = Date.now();
      }
      if (!expandAllButton() && messages.length && Date.now() - stableSince >= 800) return;
    }
    throw new Error('Gmail did not finish expanding the conversation.');
  }

  const threadCopy = createCopyButton({
    className: 'gmail-conversation-copy-button',
    idleLabel: 'Copy All Emails',
    title: 'Copy all emails in this conversation as plain text',
    copyingAnnouncement: 'Copying all emails',
    onCopy: async () => {
      await expandConversation();
      const subject = Array.from(document.querySelectorAll('h2.hP'))
        .find((heading) => heading.getClientRects().length > 0)?.innerText.trim();
      const prepared = visibleMessages().map((body) => prepareMessage(body, { includeMetadata: true }));
      const recognized = [];
      for (const message of prepared) recognized.push(await recognizeMessageImages(message));
      const messages = recognized.filter(Boolean).join('\n\n---\n\n');
      const text = [subject ? `Subject: ${subject}` : '', messages]
        .filter(Boolean)
        .join('\n\n');

      if (!messages) {
        return { copied: false, announcement: 'No emails found to copy' };
      }
      await navigator.clipboard.writeText(text);
      return { copied: true, announcement: 'Copied all emails to clipboard' };
    },
  });

  threadCopy.button.hidden = true;
  document.body.append(threadCopy.button, statusRegion);

  const emailRows = new WeakMap();

  function getOrCreateEmailRow(body) {
    let row = emailRows.get(body);
    if (row) return row;

    row = document.createElement('div');
    row.className = 'gmail-email-copy-row';
    const { button } = createCopyButton({
      className: 'gmail-email-copy-button',
      idleLabel: 'Copy Email',
      title: 'Copy this email as plain text',
      copyingAnnouncement: 'Copying email',
      onCopy: async () => {
        const prepared = prepareMessage(body, { includeSender: true, includeMetadata: false });
        const text = (await recognizeMessageImages(prepared)).trim();
        if (!text) {
          return { copied: false, announcement: 'No email text found to copy' };
        }
        await navigator.clipboard.writeText(text);
        return { copied: true, announcement: 'Copied email to clipboard' };
      },
    });
    row.appendChild(button);
    emailRows.set(body, row);
    return row;
  }

  function syncPerEmailButtons(messages) {
    for (const body of messages) {
      const row = getOrCreateEmailRow(body);
      const boundary = findTrailingBoundary(body);
      const targetParent = boundary ? boundary.parentNode : body;
      const targetBefore = boundary || null;
      if (row.parentNode !== targetParent || row.nextSibling !== targetBefore) {
        targetParent.insertBefore(row, targetBefore);
      }
    }
  }

  function updateUI(mutations) {
    if (mutations?.every((mutation) => mutation.target instanceof Element
      && mutation.target.closest('.gmail-email-copy-row, .gmail-conversation-copy-button, .gmail-conversation-copy-status'))) {
      return;
    }
    const messages = visibleMessages();
    threadCopy.button.hidden = messages.length === 0;
    if (messages.length === 0) {
      threadCopy.resetIfIdleReady();
      return;
    }
    syncPerEmailButtons(messages);
  }

  const observer = new MutationObserver(updateUI);
  observer.observe(document.body, { childList: true, subtree: true });
  updateUI();
})();

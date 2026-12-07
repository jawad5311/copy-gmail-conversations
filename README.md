# Copy Gmail Conversations

Expand and copy Gmail conversations as clean plain text with local inline-image OCR and attachment names.

A Chrome extension that adds a floating **Copy All Emails** button when message text is visible in Gmail, plus an inline **Copy Email** button inside each expanded email right before its signature or quoted block.

- **Copy All Emails**: Uses Gmail's **Expand all** control if available, then copies the subject and each visible email's sender, date, cleaned body, inline-image OCR text, and attachments as plain text separated by `---`.
- **Copy Email**: Appears at the end of each expanded email's body (above the signature and trimmed/quoted replies) and copies that single email starting with `From: <sender>` followed by the cleaned text and inline-image OCR without its signature.

The extension removes common marked signatures, quoted sections, and original-message separators. It reads English text from accessible inline images locally and inserts the recognized text at the image's position. Images that could not be read show `[Inline image]`. Attachments are listed by name when recognized. The current control lookup uses Gmail's English label.

## Features

- **One-click thread copy**: Expands collapsed messages in the open Gmail thread and formats Subject, `From`, `Date`, body text, and attachments cleanly.
- **Signal-focused cleanup**: Strips marked signatures, quoted replies, and `Original Message` separators without modifying the visible Gmail page.
- **Local image OCR**: Runs Tesseract.js offline in an offscreen extension document to transcribe readable inline images in place.
- **Accessible floating control**: Uses a translucent, theme-adaptive floating pill with state icons, keyboard focus rings, live screen-reader announcements, and support for reduced motion, reduced transparency, and increased contrast.

## Install for development

1. Run `npm ci` from the project folder to prepare the local OCR files. Then open Chrome and visit `chrome://extensions`.
2. Turn on **Developer mode**.
3. Select **Load unpacked** and choose this project folder (the folder containing `manifest.json`).
4. Open or refresh Gmail, open a conversation, and select **Copy All Emails** (for the full thread) or **Copy Email** at the end of any expanded message. Then paste the result wherever you need it.
5. After changing the extension files, select the extension's reload button on `chrome://extensions` and refresh Gmail.

The extension retrieves images from Gmail or Gmail's Google image proxy. Image recognition runs locally, and conversation content stays on the computer. It needs clipboard permission to copy the text.

## Project environment

The extension itself uses JavaScript and does not require Python. A Python virtual environment (`.venv`) is provided for future development tools. In PowerShell, activate it with `.\.venv\Scripts\Activate.ps1` and leave it with `deactivate`. To recreate it with an installed Python, run `python -m venv .venv`.

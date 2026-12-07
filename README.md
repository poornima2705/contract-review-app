# Contract Review App

A simple web app for reviewing a contract with a chat assistant. Built with plain HTML, CSS and JavaScript — no frameworks, no build tools.

## Key features

- **Two-column layout:** the contract on the left, the chat on the right. Both panels scroll independently.
- **PDF upload and preview:** drag and drop a PDF (or browse for one) and read it in the left panel. You can replace or remove it at any time.
- **Chat with your contract:** type a question and press Send (or Enter). The PDF and your question are sent to a webhook, and the reply appears in the chat.
- **Cited answers:** each reply shows the answer, the supporting clauses ("Citations") and a short "Reasoning" note. If the contract doesn't contain the answer, the reply says so.

## Run it locally

1. Download or clone this repository.
2. Open `index.html` in your browser (double-click it).

That's all. There is nothing to install.

## Connect your own webhook

The chat sends a `POST` request (multipart form data with `file` and `message`) to the URL set at the top of `app.js`:

```js
var WEBHOOK_URL = "https://...";
```

The webhook must reply with JSON in this shape:

```json
{
  "response": "The answer",
  "citation": ["Section 4.2: exact clause text"],
  "reasoning": "Why the citations support the answer."
}
```

Notes:

- The webhook must allow cross-origin (CORS) requests, otherwise the browser will block them.
- n8n "test" webhook URLs only respond after you click "Execute workflow" in n8n. Use the production URL for normal use.
- The full contract is uploaded to the webhook with every message, so only use a webhook you trust.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Styling (navy and orange theme) |
| `app.js` | Upload, preview and chat/webhook logic |

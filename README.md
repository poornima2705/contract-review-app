# Contract Review App

A simple web app for reviewing a contract with a chat assistant. Built with plain HTML, CSS and JavaScript — no frameworks, no build tools.

## Key features

- **Two-column layout:** the contract on the left, the chat on the right. Both panels scroll independently.
- **PDF upload and preview:** drag and drop a PDF (or browse for one) and read it in the left panel. You can replace or remove it at any time.
- **Indexing on upload:** the PDF is sent once, as soon as you upload it. Chat stays disabled until indexing succeeds.
- **Chat with your contract:** type a question and press Send (or Enter). Only your question is sent, and the reply appears in the chat. One contract is loaded at a time.
- **Cited answers:** each reply shows the answer, the supporting clauses ("Citations") and a short "Reasoning" note. If the contract doesn't contain the answer, the reply says so.
- **Feedback form:** the header's Feedback button opens a rating and comment form. Responses are saved to Supabase.
- **Chat history:** questions and answers are saved to Supabase per contract. A contract is identified by its file name plus a short content hash, so two different files with the same name stay separate. Open **Chat history** to read them again, also after a reload.

## Run it locally

1. Download or clone this repository.
2. Copy `config.example.js` to `config.js` and fill in your Supabase URL, publishable (anon) key and two webhook URLs.
3. Open `index.html` in your browser (double-click it).

That's all. There is nothing to install.

## Connect your own webhooks

The app uses two `POST` webhooks (multipart form data), set in `config.js`:

| Setting | When it is called | Field |
| --- | --- | --- |
| `INGEST_WEBHOOK_URL` | Once, after a PDF is uploaded | `data` (the PDF file) |
| `CHAT_WEBHOOK_URL` | Every chat message | `message` (text) |

The ingestion webhook should respond only after indexing has finished. The backend keeps a single contract, so each upload replaces the previous one.

The chat webhook must reply with JSON in this shape:

```json
{
  "response": "The answer",
  "citation": ["Section 4.2: exact clause text"],
  "reasoning": "Why the citations support the answer."
}
```

Notes:

- Both webhooks must allow cross-origin (CORS) requests, otherwise the browser will block them.
- n8n "test" webhook URLs only respond after you click "Execute workflow" in n8n. Use the production URL for normal use.
- The full contract is uploaded to the ingestion webhook, so only use a webhook you trust.

## Database (Supabase)

Tables `feedback` and `chat_messages`, plus the `chat_contracts` view used by the history list. Row Level Security lets the app add feedback but not read it, and add and read chat messages. Nothing can be updated or deleted from the app.

There is no login, so **anyone who has the publishable key can read every saved chat**. Do not use confidential contracts.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Styling (navy and orange theme) |
| `app.js` | Upload, indexing, preview and chat logic |
| `feedback.js` | Feedback form |
| `history.js` | Saving and showing chat history |
| `db.js` | Small Supabase client |
| `config.js` | Your keys and webhook URLs (not committed) |

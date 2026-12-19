# Karz Kavach (Loan Shield)

**See the real cost of a loan before you sign.**

Karz Kavach is an AI agent that reads a loan agreement, EMI schedule or lending-app screenshot, computes the true APR, checks the lender, and explains the verdict in English, Hindi, Marathi or Hinglish. Built for **Gemini 4 Sprints (Pune Edition)**, track: Open Innovation / AI for India.

**Live app:** https://karz-kavach-loan-shield-471533641738.asia-southeast1.run.app/

## The problem

Gig workers, shopkeepers and farmers sign EMI plans and digital-lending terms written in dense English. "Flat" interest rates, upfront processing fees and penalty clauses hide the real cost, and some lending apps are not registered at all. Borrowers have no affordable way to get a second opinion before signing.

Example: a loan advertised at "2% per month" (about 24% a year) with a flat rate and a Rs. 1,000 upfront fee on Rs. 20,000 has a true APR of about **53.88%**.

## What it does

1. **Reads the document** (photo or screenshot) with Gemini multimodal and extracts lender, amount, written rate, interest type, tenure, EMI, fees and penalties as structured JSON.
2. **Computes the real cost** with Gemini code execution: total repaid, extra paid, and true APR on the net amount received. Shows "Advertised vs Real APR".
3. **Checks the lender** with Grounding with Google Search: Verified, Warning or Could not verify, with source links. It never guesses.
4. **Gives a verdict**: Safe, Risky or Predatory, with short plain-language reasons.
5. **Speaks your language**: English, Hindi, Marathi, Hinglish, with voice questions and spoken answers.
6. **Drafts action**: a negotiation message and a complaint draft filled with the extracted numbers.

A **Try with a sample loan** button runs the full flow without needing a document.

## Google tools used

- Google AI Studio (Build mode)
- Gemini API: multimodal document understanding, structured output
- Gemini code execution tool (exact APR maths)
- Grounding with Google Search (lender verification)
- Gemini text-to-speech and voice input
- Google Cloud Run (deployment)

## Architecture

```
Phone / browser (React + Vite UI)
        |
        v
Cloud Run service (Express server)
        |
        v
Gemini API: vision + structured output, code execution,
            Search grounding (separate call), text-to-speech
```

The API key stays on the server and is never sent to the browser.

## Run locally

```bash
npm install
cp .env.example .env     # add your Gemini API key
npm run dev
```

Check `package.json` for the exact scripts. You need Node.js 18 or later and a Gemini API key from https://aistudio.google.com/apikey.

## Tech stack

Vite, React 19, Tailwind CSS v4, Express (TypeScript), Gemini API.

## Limitations

- Informational only, not financial or legal advice. Always compare with your signed Key Fact Statement.
- Accuracy depends on how clearly the document can be read.
- The lender check uses web search, not an official regulator database, so genuine small lenders may return "Could not verify".

## What's next

WhatsApp bot, more Indian languages, official regulator-list integration, offer comparison, and partnerships with NGOs and banks.

## Author

Soham Patil ([@sohampatil01-svg](https://github.com/sohampatil01-svg))

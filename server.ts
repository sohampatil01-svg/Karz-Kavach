import dotenv from "dotenv";
dotenv.config();

import express from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/gif",
]);

const MAX_BASE64_LENGTH = Math.ceil((8 * 1024 * 1024 * 4) / 3) + 1024; // 8 MB decoded binary limit
const LENDER_RETRY_DELAY_MS = 2500;

interface CachedLenderCheck {
  status: "Verified" | "Could not verify" | "Warning";
  lender_queried: string | null;
  entity_type: string | null;
  summary: string;
  sources: Array<{ url: string; title: string }>;
}

const lenderCheckCache = new Map<string, CachedLenderCheck>();

function normalizeLenderCacheKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as {
    status?: number;
    statusCode?: number;
    message?: string;
    error?: { message?: string; status?: string };
  };
  const code = errObj.statusCode ?? errObj.status;
  const msg = `${errObj.message ?? ""} ${errObj.error?.message ?? ""} ${errObj.error?.status ?? ""}`;
  return code === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(msg);
}

const SYSTEM_INSTRUCTION = `You are a careful financial document extractor for Karz Kavach (Loan Shield).
Analyze the provided image of a loan agreement, sanction letter, Key Fact Statement (KFS), EMI schedule, or lending-app screenshot.

Extract ONLY facts that are explicitly visible in the image. Never invent, guess, calculate missing fees, or fill in assumed values.
If a field is not clearly stated or unreadable in the image, return null for that field.

Field rules:
- lender_name: The lender name is often NOT in a labeled field. Carefully scan the ENTIRE image: logos, stylized wordmarks, header banners, letterheads, watermarks, footers, copyright notices, app name/title bars in mobile screenshots, email/website domains if clearly branding the lender, official stamps/seals, and signature blocks. Use the most prominent issuing company, bank, NBFC, or lending app name as lender_name, preserving exact spelling. Do NOT mistake the borrower's name for the lender. If no lender name can be found anywhere, return null.
- lender_name_source: Short phrase describing where on the document you found lender_name (e.g., "header banner", "top-left logo", "letterhead", "app title bar", "footer", "rubber stamp", "signature block", "labeled field"). If lender_name is null, return null.
- lender_registration_info: Any RBI license number, Certificate of Registration (CoR) number, CIN (Corporate Identity Number), NBFC registration text, or partner/regulated entity bank/NBFC name written anywhere on the document (including fine print, headers, and footers). Combine concisely if multiple are present. Otherwise null.
- loan_amount: Principal loan / sanctioned / disbursed amount with currency symbol exactly as shown (e.g. "₹50,000" or "Rs. 1,20,000"). Otherwise null.
- interest_rate_text: Copy the interest rate text verbatim as written (e.g. "24% p.a.", "2% per month", "14.5% p.a. reducing"). Include period/suffix if shown. Otherwise null.
- interest_type: Return ONLY "flat" or "reducing" if explicitly stated (including "diminishing balance" -> "reducing", "flat rate" -> "flat"). If the document does not explicitly state flat or reducing, return null.
- tenure_months: Total repayment tenure expressed as a number of months (integer or decimal if clearly stated in months or unambiguously convertible like "2 years" -> 24, "1 year" -> 12). If stated only in days/weeks or missing/unclear, return null.
- emi_amount: Scheduled EMI or monthly installment amount with currency symbol if shown. If multiple varying installments appear without a single EMI, summarize clearly or return null if unreadable.
- processing_fee: Processing fee / origination fee amount and/or percentage as written (e.g. "₹1,500 (3%)" or "2% + GST"). Otherwise null.
- other_fees: Any other stated charges such as GST on fees, stamp duty, documentation fee, insurance, convenience fee, platform fee, prepayment/foreclosure charges, lock-in periods or prepayment restrictions, or broken period interest. Combine concisely into one string. Otherwise null.
- late_penalty_terms: Any stated late payment charges, penal interest, overdue fees, ECS/NACH bounce charges, or cheque return penalties. Copy key numbers and conditions faithfully. Otherwise null.

Return strictly valid JSON matching the requested schema with all 11 keys present.`;

const LOAN_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    lender_name: {
      type: ["string", "null"],
      description: "Most prominent bank, NBFC, or lending app name found anywhere on the document (logos, banners, letterheads, footers, app UI, stamps, signature blocks), or null if not found anywhere.",
    },
    lender_name_source: {
      type: ["string", "null"],
      description: 'Where on the document lender_name was found (e.g. "header banner", "logo", "letterhead", "footer", "app name", "stamp", "signature block"), or null if lender_name is null.',
    },
    lender_registration_info: {
      type: ["string", "null"],
      description: "Any RBI license number, CIN, NBFC registration, or partner bank/lending entity written on the document, or null if absent.",
    },
    loan_amount: {
      type: ["string", "null"],
      description: "Loan principal amount as written with currency symbol, or null if missing.",
    },
    interest_rate_text: {
      type: ["string", "null"],
      description: "Interest rate verbatim as written in the document, or null if missing.",
    },
    interest_type: {
      type: ["string", "null"],
      description: 'Must be "flat", "reducing", or null if not explicitly stated.',
    },
    tenure_months: {
      type: ["number", "null"],
      description: "Loan tenure in months as a number, or null if missing or not stated in months/years.",
    },
    emi_amount: {
      type: ["string", "null"],
      description: "EMI installment amount as written with currency symbol, or null if missing.",
    },
    processing_fee: {
      type: ["string", "null"],
      description: "Processing or origination fee as written, or null if missing.",
    },
    other_fees: {
      type: ["string", "null"],
      description: "Other stated fees (GST, insurance, stamp duty, convenience, foreclosure, etc.), or null if none stated.",
    },
    late_penalty_terms: {
      type: ["string", "null"],
      description: "Late payment penalty, overdue interest, or bounce charge terms as stated, or null if missing.",
    },
  },
  required: [
    "lender_name",
    "lender_name_source",
    "lender_registration_info",
    "loan_amount",
    "interest_rate_text",
    "interest_type",
    "tenure_months",
    "emi_amount",
    "processing_fee",
    "other_fees",
    "late_penalty_terms",
  ],
};

function cleanNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower === "null" ||
    lower === "n/a" ||
    lower === "na" ||
    lower === "none" ||
    lower === "not stated" ||
    lower === "not specified" ||
    lower === "not mentioned" ||
    lower === "not available" ||
    lower === "unknown"
  ) {
    return null;
  }
  return trimmed;
}

function normalizeInterestType(value: unknown): "flat" | "reducing" | null {
  const str = cleanNullableString(value);
  if (!str) return null;
  const lower = str.toLowerCase();
  if (lower.includes("flat")) return "flat";
  if (lower.includes("reduc") || lower.includes("diminish")) return "reducing";
  return null;
}

function normalizeTenureMonths(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === "string") {
    const cleaned = cleanNullableString(value);
    if (!cleaned) return null;
    const match = cleaned.match(/(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const num = Number(match[1]);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return null;
}

function normalizeLoanPayload(raw: Record<string, unknown>) {
  const lenderName = cleanNullableString(raw.lender_name);
  return {
    lender_name: lenderName,
    lender_name_source: lenderName ? cleanNullableString(raw.lender_name_source) : null,
    lender_registration_info: cleanNullableString(raw.lender_registration_info),
    loan_amount: cleanNullableString(raw.loan_amount),
    interest_rate_text: cleanNullableString(raw.interest_rate_text),
    interest_type: normalizeInterestType(raw.interest_type),
    tenure_months: normalizeTenureMonths(raw.tenure_months),
    emi_amount: cleanNullableString(raw.emi_amount),
    processing_fee: cleanNullableString(raw.processing_fee),
    other_fees: cleanNullableString(raw.other_fees),
    late_penalty_terms: cleanNullableString(raw.late_penalty_terms),
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    const err = new Error("GEMINI_API_KEY is not configured. Please check your secret configuration in Settings > Secrets.");
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

let cachedAudioAi: GoogleGenAI | null = null;

function getAudioGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    const err = new Error("GEMINI_API_KEY is not configured. Please check your secret configuration in Settings > Secrets.");
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }
  if (!cachedAudioAi) {
    // Audio transcription and TTS require v1beta
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return cachedAudioAi;
}

type SupportedLanguage = "english" | "hindi" | "marathi" | "hinglish";

function normalizeLanguage(value: unknown): SupportedLanguage {
  if (typeof value !== "string") return "english";
  const lower = value.trim().toLowerCase();
  if (lower === "hindi" || lower === "hi") return "hindi";
  if (lower === "marathi" || lower === "mr") return "marathi";
  if (lower === "hinglish") return "hinglish";
  return "english";
}

function getLanguageInstructions(lang: SupportedLanguage): { label: string; bcp47: string; style: string } {
  switch (lang) {
    case "hindi":
      return {
        label: "Hindi (Devanagari script)",
        bcp47: "hi-IN",
        style: "Write in very simple everyday spoken Hindi (Devanagari script) that a local shopkeeper understands easily. Avoid heavy formal/Sanskritized words. Keep all numbers and currency symbols strictly in standard digits (0-9, ₹, %).",
      };
    case "marathi":
      return {
        label: "Marathi (Devanagari script)",
        bcp47: "mr-IN",
        style: "Write in very simple everyday spoken Marathi (Devanagari script) that a local shopkeeper understands easily. Avoid overly formal textbook words. Keep all numbers and currency symbols strictly in standard digits (0-9, ₹, %).",
      };
    case "hinglish":
      return {
        label: "Hinglish (Hindi written in English/Roman letters)",
        bcp47: "hi-IN",
        style: "Write in very simple, friendly everyday Hinglish (natural spoken Hindi written in Roman/English letters, e.g., 'Aapko haath mein ₹96,460 milenge aur kul ₹1,11,996 wapas dene honge'). Keep all numbers and currency symbols strictly exact (0-9, ₹, %).",
      };
    default:
      return {
        label: "English",
        bcp47: "en-IN",
        style: "Write in very simple, clear everyday English that a small shopkeeper understands immediately. Avoid banking jargon. Keep all numbers and currency symbols strictly exact.",
      };
  }
}

function parseJsonResponse(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("The extraction model returned an empty response.");
  }
  // Strip optional markdown code fences defensively if ever returned
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const parsed: unknown = JSON.parse(unfenced);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The extraction response was not a valid JSON object.");
  }
  return parsed as Record<string, unknown>;
}

function extractErrorDetails(error: unknown): { status: number; message: string } {
  const fallback = {
    status: 502,
    message: "Unable to analyze the image right now. Please try again with a clearer photo.",
  };
  if (!error || typeof error !== "object") {
    return fallback;
  }
  const errObj = error as { status?: number; statusCode?: number; message?: string; error?: { message?: string; status?: string } };
  const statusCode = errObj.statusCode || errObj.status || 502;
  const rawMessage = errObj.error?.message || errObj.message || "";

  if (statusCode === 403 || rawMessage.includes("PERMISSION_DENIED") || rawMessage.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Gemini API access was denied. Please check your GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (statusCode === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "API rate limit or quota reached. Please wait a moment and try again, or check your key tier in Settings > Secrets.",
    };
  }
  if (statusCode === 404 || rawMessage.includes("NOT_FOUND")) {
    return {
      status: 502,
      message: "Configured Gemini model could not be found. Please try again later.",
    };
  }
  if (errObj.statusCode === 500 && rawMessage.includes("GEMINI_API_KEY")) {
    return { status: 500, message: rawMessage };
  }
  if (rawMessage) {
    return {
      status: statusCode >= 400 && statusCode < 600 ? statusCode : 502,
      message: rawMessage,
    };
  }
  return fallback;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: "18mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/extract-loan", async (req: Request, res: Response) => {
    try {
      const body = req.body as { imageBase64?: unknown; mimeType?: unknown } | undefined;
      if (!body || typeof body.imageBase64 !== "string" || typeof body.mimeType !== "string") {
        res.status(400).json({ error: "Please provide a valid image file and MIME type." });
        return;
      }

      const rawMime = body.mimeType.trim().toLowerCase();
      const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
      if (!ALLOWED_MIME_TYPES.has(rawMime)) {
        res.status(400).json({
          error: "Unsupported image format. Upload a JPEG, PNG, WebP, HEIC, or GIF photo.",
        });
        return;
      }

      // Support either raw base64 or full data URL
      const base64Data = body.imageBase64.includes(",")
        ? body.imageBase64.split(",").slice(1).join(",").trim()
        : body.imageBase64.trim();

      if (!base64Data || base64Data.length < 32) {
        res.status(400).json({ error: "The uploaded image appears to be empty." });
        return;
      }
      if (base64Data.length > MAX_BASE64_LENGTH) {
        res.status(413).json({ error: "Image is larger than 8 MB. Please choose a smaller photo under 8 MB." });
        return;
      }

      const ai = getGeminiClient();

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: SYSTEM_INSTRUCTION,
        store: false,
        input: [
          {
            type: "image",
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: "text",
            text: "Extract the loan agreement, EMI schedule, or lending-app screenshot terms into the required JSON object. Set any missing or unreadable field to null.",
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: LOAN_EXTRACTION_SCHEMA,
        },
      });

      const outputText = interaction.output_text;
      if (!outputText) {
        res.status(502).json({
          error: "Gemini did not return any extracted text for this image. Please retry with a clearer photo.",
        });
        return;
      }

      const parsed = parseJsonResponse(outputText);
      const data = normalizeLoanPayload(parsed);

      res.json({ data });
    } catch (error) {
      const details = extractErrorDetails(error);
      console.error("[extract-loan] error:", error);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post("/api/calculate-real-cost", async (req: Request, res: Response) => {
    try {
      const body = req.body as { loan?: unknown } | undefined;
      if (!body || !body.loan || typeof body.loan !== "object" || Array.isArray(body.loan)) {
        res.status(400).json({ error: "Please provide extracted loan data to calculate the real cost." });
        return;
      }

      const loan = normalizeLoanPayload(body.loan as Record<string, unknown>);
      const ai = getGeminiClient();

      const calcSystemInstruction = `You are a precision financial calculation engine for Karz Kavach (Loan Shield).
You MUST use the code_execution tool (Python) to compute every numeric result accurately — never do mental arithmetic.

Given the extracted loan terms JSON:
1. Parse currency symbol (default "₹" if INR/Rs/₹ or Indian formatting is used, "$" if USD, etc., or null if unspecified) and numeric principal_amount from loan_amount.
2. Parse numeric tenure_months_used from tenure_months.
3. Parse upfront fees ONLY (NOT contingent penalties like late payment fees, bounce charges, or foreclosure/prepayment fees):
   - processing_fee (if percentage like "2% + 18% GST", compute 2% of principal_amount, then add 18% GST on that fee).
   - Mandatory upfront items from other_fees (such as stamp duty, documentation fee, convenience fee, platform fee, mandatory insurance, GST on processing fee if not already included). Be careful NOT to double-count GST if processing_fee already includes it.
   - Set upfront_fees_total to the sum of upfront fees (0.0 if none stated).
4. Determine emi_amount_used:
   - Parse directly from emi_amount if provided.
   - If emi_amount is missing/null, ONLY derive it if loan_amount, tenure_months, interest_rate_text, and interest_type ("flat" or "reducing") are all clearly known. Mark emi_was_derived = true in that case. Otherwise set computable = false.
5. Check if computable:
   - Required: principal_amount > 0, tenure_months_used > 0, emi_amount_used > 0.
   - If any required input is missing or invalid, set computable = false, populate missing_inputs with plain-English field names, explain clearly in explanation, and return null for uncomputable metrics.
6. In Python, compute:
   - net_disbursed_amount = principal_amount - upfront_fees_total
   - total_amount_repaid = emi_amount_used * tenure_months_used
   - total_interest_paid = total_amount_repaid - principal_amount
   - total_extra_paid = total_amount_repaid - net_disbursed_amount (equals total_interest_paid + upfront_fees_total — the total cost over what the borrower actually keeps after upfront fees)
   - Solve for monthly rate r using bisection (100 iterations) in Python such that:
     net_disbursed_amount = emi_amount_used * (1 - (1 + r)**(-n)) / r   (handle r near 0 safely)
     Then:
     - true_apr_percent = round(r * 12 * 100, 2)  (standard nominal APR matching RBI Key Fact Statement)
     - effective_annual_rate_percent = round(((1 + r)**12 - 1) * 100, 2)
   - Note: If emi_amount_used * tenure_months_used < net_disbursed_amount (unusual zero/negative edge case), report computable = false with a clear explanation.
7. Advertised rate comparison:
   - Parse the numeric annualized advertised rate percentage from interest_rate_text. If stated "per month" / "p.m." (e.g., "2% per month"), keep the exact label in advertised_rate_label and note both the stated rate and its annualized equivalent (rate * 12) so the comparison is apples-to-apples (use the annualized % for advertised_rate_percent when clearly monthly, and note it in assumptions).
   - Format comparison_line cleanly as:
     "Advertised: X% vs Real APR: Y%"
     (where X matches the advertised percentage cleanly, e.g., "14.5" or "24", and Y is formatted to 2 decimal places e.g., "29.42"). If advertised rate is missing, set comparison_line to null.
8. Print the computed JSON in Python stdout AND return ONLY a single valid JSON object in your final message with these exact keys:
{
  "computable": boolean,
  "currency_symbol": string | null,
  "principal_amount": number | null,
  "upfront_fees_total": number | null,
  "net_disbursed_amount": number | null,
  "emi_amount_used": number | null,
  "emi_was_derived": boolean,
  "tenure_months_used": number | null,
  "total_amount_repaid": number | null,
  "total_interest_paid": number | null,
  "total_extra_paid": number | null,
  "advertised_rate_label": string | null,
  "advertised_rate_percent": number | null,
  "true_apr_percent": number | null,
  "comparison_line": string | null,
  "effective_annual_rate_percent": number | null,
  "assumptions": string[],
  "missing_inputs": string[],
  "explanation": string | null
}`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: calcSystemInstruction,
        store: false,
        tools: [{ type: "code_execution" }],
        input: [
          {
            type: "text",
            text: `Run Python code via code_execution to compute the total amount repaid, total extra paid over the loan amount (including upfront fees), and true APR for this extracted loan:\n${JSON.stringify(loan, null, 2)}`,
          },
        ],
      });

      const steps = interaction.steps ?? [];
      const callsById = new Map<string, { code: string; language: string }>();
      const executionSteps: Array<{ code: string; language: string; output: string; isError: boolean }> = [];

      for (const step of steps) {
        if (step.type === "code_execution_call") {
          callsById.set(step.id, {
            code: step.arguments?.code ?? "",
            language: step.arguments?.language ?? "python",
          });
        } else if (step.type === "code_execution_result") {
          const matchedCall = callsById.get(step.call_id);
          const resultText = typeof step.result === "string" ? step.result : JSON.stringify(step.result ?? "");
          executionSteps.push({
            code: matchedCall?.code ?? "",
            language: matchedCall?.language ?? "python",
            output: resultText,
            isError: Boolean(step.is_error),
          });
        }
      }

      // Combine trailing output_text or all model_output text blocks safely
      let rawText = interaction.output_text ?? "";
      if (!rawText.trim()) {
        for (const step of steps) {
          if (step.type === "model_output") {
            for (const block of step.content ?? []) {
              if (block.type === "text" && block.text) {
                rawText += block.text;
              }
            }
          }
        }
      }

      const jsonMatch =
        rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) ||
        rawText.match(/(\{[\s\S]*\})/);

      if (!jsonMatch) {
        res.status(502).json({
          error: "Gemini code execution did not return structured calculation results. Please try again.",
        });
        return;
      }

      const parsedCalc = parseJsonResponse(jsonMatch[1]);

      const toNullableNumber = (v: unknown): number | null => {
        if (typeof v === "number" && Number.isFinite(v)) return v;
        if (typeof v === "string") {
          const n = Number(v.replace(/[^0-9.-]/g, ""));
          return Number.isFinite(n) ? n : null;
        }
        return null;
      };

      const toStringArray = (v: unknown): string[] => {
        if (!Array.isArray(v)) return [];
        return v
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean);
      };

      const calculation = {
        computable: Boolean(parsedCalc.computable),
        currency_symbol: cleanNullableString(parsedCalc.currency_symbol),
        principal_amount: toNullableNumber(parsedCalc.principal_amount),
        upfront_fees_total: toNullableNumber(parsedCalc.upfront_fees_total),
        net_disbursed_amount: toNullableNumber(parsedCalc.net_disbursed_amount),
        emi_amount_used: toNullableNumber(parsedCalc.emi_amount_used),
        emi_was_derived: Boolean(parsedCalc.emi_was_derived),
        tenure_months_used: toNullableNumber(parsedCalc.tenure_months_used),
        total_amount_repaid: toNullableNumber(parsedCalc.total_amount_repaid),
        total_interest_paid: toNullableNumber(parsedCalc.total_interest_paid),
        total_extra_paid: toNullableNumber(parsedCalc.total_extra_paid),
        advertised_rate_label: cleanNullableString(parsedCalc.advertised_rate_label),
        advertised_rate_percent: toNullableNumber(parsedCalc.advertised_rate_percent),
        true_apr_percent: toNullableNumber(parsedCalc.true_apr_percent),
        comparison_line: cleanNullableString(parsedCalc.comparison_line),
        effective_annual_rate_percent: toNullableNumber(parsedCalc.effective_annual_rate_percent),
        assumptions: toStringArray(parsedCalc.assumptions),
        missing_inputs: toStringArray(parsedCalc.missing_inputs),
        explanation: cleanNullableString(parsedCalc.explanation),
        execution_steps: executionSteps,
      };

      res.json({ calculation });
    } catch (error) {
      const details = extractErrorDetails(error);
      console.error("[calculate-real-cost] error:", error);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post("/api/check-loan-verdict", async (req: Request, res: Response) => {
    try {
      const body = req.body as { loan?: unknown; calculation?: unknown } | undefined;
      if (!body || !body.loan || typeof body.loan !== "object" || Array.isArray(body.loan)) {
        res.status(400).json({ error: "Please provide extracted loan data." });
        return;
      }
      if (!body.calculation || typeof body.calculation !== "object" || Array.isArray(body.calculation)) {
        res.status(400).json({ error: "Please calculate the real cost before checking the loan verdict." });
        return;
      }

      const loan = normalizeLoanPayload(body.loan as Record<string, unknown>);
      const calcRaw = body.calculation as Record<string, unknown>;
      const trueApr = typeof calcRaw.true_apr_percent === "number" && Number.isFinite(calcRaw.true_apr_percent)
        ? calcRaw.true_apr_percent
        : null;
      const principal = typeof calcRaw.principal_amount === "number" && Number.isFinite(calcRaw.principal_amount)
        ? calcRaw.principal_amount
        : null;
      const upfrontFees = typeof calcRaw.upfront_fees_total === "number" && Number.isFinite(calcRaw.upfront_fees_total)
        ? calcRaw.upfront_fees_total
        : 0;
      const feeRatioPercent = principal && principal > 0 ? Number(((upfrontFees / principal) * 100).toFixed(2)) : null;

      const ai = getGeminiClient();

      const verdictSchema = {
        type: "object",
        properties: {
          verdict: {
            type: "string",
            enum: ["Safe", "Risky", "Predatory"],
            description: "Overall loan fairness/risk verdict.",
          },
          summary: {
            type: "string",
            description: "One clear plain-language sentence summarizing why the loan received this verdict.",
          },
          reasons: {
            type: "array",
            items: { type: "string" },
            description: "Exactly 3 short, plain-language reasons covering APR, upfront fees, penalties, and prepayment terms.",
          },
        },
        required: ["verdict", "summary", "reasons"],
      };

      const verdictInstruction = `You are a borrower-protection analyst for Karz Kavach (Loan Shield).
Classify the loan as exactly one of: "Safe", "Risky", or "Predatory".

Mandatory verdict rules:
1. True APR thresholds (strict):
   - Above 50% p.a. -> MUST be "Predatory".
   - Above 36% p.a. (up to 50%) -> MUST be at least "Risky" (can be "Predatory" if combined with abusive fees/penalties).
   - 36% p.a. or below -> judge using upfront fees, penalties, and prepayment restrictions.
2. Upfront fees deducted from loan (processing fee, GST, convenience, documentation, mandatory insurance):
   - High upfront deductions (e.g., > 5% of principal raises risk; > 10% is severe).
3. Penalty clauses (late payment fees, steep daily/monthly penal interest, high bounce charges, harsh collection/recovery terms).
4. Prepayment / foreclosure restrictions (lock-in periods, heavy foreclosure charges, disallowing early repayment).

Return strictly JSON matching the schema:
- verdict: "Safe" | "Risky" | "Predatory"
- summary: 1 short, plain-English sentence (under 24 words).
- reasons: EXACTLY 3 short, plain-English bullets (each under 20 words, no jargon) referencing the actual extracted figures or noting when a clause is missing/unclear.`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: verdictInstruction,
        store: false,
        input: [
          {
            type: "text",
            text: `Evaluate this loan and return the verdict JSON:\n${JSON.stringify(
              {
                extracted_loan: loan,
                computed_metrics: {
                  true_apr_percent: trueApr,
                  advertised_rate_label: calcRaw.advertised_rate_label ?? null,
                  principal_amount: principal,
                  upfront_fees_total: upfrontFees,
                  upfront_fees_percent_of_principal: feeRatioPercent,
                  net_disbursed_amount: calcRaw.net_disbursed_amount ?? null,
                  total_amount_repaid: calcRaw.total_amount_repaid ?? null,
                  total_extra_paid: calcRaw.total_extra_paid ?? null,
                },
              },
              null,
              2
            )}`,
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: verdictSchema,
        },
      });

      const rawOutput = interaction.output_text ?? "";
      if (!rawOutput.trim()) {
        res.status(502).json({ error: "Gemini did not return a loan verdict. Please try again." });
        return;
      }

      const parsed = parseJsonResponse(rawOutput);
      const rawVerdict = typeof parsed.verdict === "string" ? parsed.verdict.trim() : "";
      let verdict: "Safe" | "Risky" | "Predatory" =
        rawVerdict === "Predatory" ? "Predatory" : rawVerdict === "Risky" ? "Risky" : "Safe";

      // Enforce hard APR guardrails deterministically
      if (trueApr !== null) {
        if (trueApr > 50) {
          verdict = "Predatory";
        } else if (trueApr > 36 && verdict === "Safe") {
          verdict = "Risky";
        }
      }

      const reasons = Array.isArray(parsed.reasons)
        ? parsed.reasons
            .map((r) => (typeof r === "string" ? r.trim() : ""))
            .filter(Boolean)
            .slice(0, 3)
        : [];

      const summary = cleanNullableString(parsed.summary) ?? "";

      res.json({
        verdict: {
          verdict,
          summary,
          reasons,
        },
      });
    } catch (error) {
      const details = extractErrorDetails(error);
      console.error("[check-loan-verdict] error:", error);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post("/api/check-lender", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        lender_name?: unknown;
        lender_registration_info?: unknown;
      } | undefined;

      const lenderName = cleanNullableString(body?.lender_name);
      const regInfo = cleanNullableString(body?.lender_registration_info);

      if (!lenderName) {
        res.json({
          lenderCheck: {
            status: "Could not verify",
            lender_queried: null,
            entity_type: null,
            summary:
              "No lender name was found in the document, so registration could not be checked against RBI or public records.",
            sources: [],
          },
        });
        return;
      }

      const cacheKey = normalizeLenderCacheKey(lenderName);
      const cached = lenderCheckCache.get(cacheKey);
      if (cached) {
        res.json({ lenderCheck: cached });
        return;
      }

      const ai = getGeminiClient();

      const lenderInstruction = `You are a regulatory verification assistant for Karz Kavach (Loan Shield).
Use Google Search to check whether the named lender is:
- An RBI-regulated bank (scheduled commercial bank, small finance bank, etc.)
- A registered NBFC (Non-Banking Financial Company) with the Reserve Bank of India (rbi.org.in)
- Listed as an authorized Digital Lending App (DLA) / Lending Service Provider (LSP) associated with an RBI-regulated entity (or check RBI's official list / Sachet warnings / regulatory cancellation / fraud alerts).

Critical honesty rules:
- NEVER guess or rely on memory without search evidence.
- If you find credible official confirmation (e.g. RBI list, bank/NBFC official site confirming registration, reputable regulatory notice, MCA/CIN record) that it is currently regulated/registered/authorized, status = "Verified".
- If you find credible alerts, RBI regulatory restrictions, cancelled registration, ban, or warnings about unlicensed/illegal lending practices, status = "Warning".
- If no reliable public source clearly confirms or flags the exact lender, status = "Could not verify".

Return ONLY a valid JSON object (you may wrap it in a \`\`\`json code fence) with these exact keys:
{
  "status": "Verified" | "Could not verify" | "Warning",
  "entity_type": string | null,
  "summary": string
}
Keep summary concise (2-3 plain-language sentences) stating exactly what the search found and noting any discrepancy if registration details on the document don't match.`;

      const queryText = regInfo
        ? `Verify lender "${lenderName}" (registration info written on document: "${regInfo}"). Is it an RBI-regulated bank, registered NBFC, or authorized digital lending app in India? Are there any RBI warnings or cancelled licenses?`
        : `Verify lender "${lenderName}". Is it an RBI-regulated bank, registered NBFC, or authorized digital lending app in India? Are there any RBI warnings or cancelled licenses?`;

      const callLenderSearch = () =>
        ai.interactions.create({
          model: "gemini-helium",
          system_instruction: lenderInstruction,
          store: false,
          tools: [{ type: "google_search" }],
          input: queryText,
        });

      let interaction: Awaited<ReturnType<typeof callLenderSearch>>;
      try {
        interaction = await callLenderSearch();
      } catch (firstError) {
        if (isRateLimitError(firstError)) {
          await sleep(LENDER_RETRY_DELAY_MS);
          interaction = await callLenderSearch();
        } else {
          throw firstError;
        }
      }

      // Extract grounded web citations from model_output steps
      const seenUrls = new Set<string>();
      const sources: Array<{ url: string; title: string }> = [];
      for (const step of interaction.steps ?? []) {
        if (step.type === "model_output") {
          for (const block of step.content ?? []) {
            if (block.type === "text") {
              for (const ann of block.annotations ?? []) {
                if (ann.type === "url_citation" && ann.url && !seenUrls.has(ann.url)) {
                  seenUrls.add(ann.url);
                  let fallbackTitle = ann.url;
                  try {
                    fallbackTitle = new URL(ann.url).hostname.replace(/^www\./, "");
                  } catch {
                    fallbackTitle = ann.url;
                  }
                  sources.push({
                    url: ann.url,
                    title: ann.title?.trim() || fallbackTitle,
                  });
                }
              }
            }
          }
        }
      }

      let rawText = interaction.output_text ?? "";
      if (!rawText.trim()) {
        for (const step of interaction.steps ?? []) {
          if (step.type === "model_output") {
            for (const block of step.content ?? []) {
              if (block.type === "text" && block.text) {
                rawText += block.text;
              }
            }
          }
        }
      }

      let status: "Verified" | "Could not verify" | "Warning" = "Could not verify";
      let entityType: string | null = null;
      let summary =
        "No reliable public source was found to verify this lender's registration status.";

      const jsonMatch =
        rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) ||
        rawText.match(/(\{[\s\S]*\})/);

      if (jsonMatch) {
        try {
          const parsed = parseJsonResponse(jsonMatch[1]);
          const s = typeof parsed.status === "string" ? parsed.status.trim() : "";
          if (s === "Verified" || s === "Warning" || s === "Could not verify") {
            status = s;
          }
          entityType = cleanNullableString(parsed.entity_type);
          summary = cleanNullableString(parsed.summary) ?? summary;
        } catch {
          if (rawText.trim()) {
            summary = rawText.trim().slice(0, 500);
          }
        }
      } else if (rawText.trim()) {
        summary = rawText.trim().slice(0, 500);
      }

      // Never allow "Verified" or "Warning" without at least one grounded web source citation
      if (sources.length === 0 && status !== "Could not verify") {
        status = "Could not verify";
        summary = `${summary} (No direct web source citation was returned to confirm this status.)`;
      }

      const lenderCheck: CachedLenderCheck = {
        status,
        lender_queried: lenderName,
        entity_type: entityType,
        summary,
        sources,
      };

      lenderCheckCache.set(cacheKey, lenderCheck);

      res.json({ lenderCheck });
    } catch (error) {
      if (isRateLimitError(error)) {
        console.warn("[check-lender] rate limit persisted after retry");
        res.status(429).json({
          error: "Lender check temporarily unavailable, try again in a minute",
        });
        return;
      }
      const details = extractErrorDetails(error);
      console.error("[check-lender] error:", error);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post("/api/localize-summary", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        language?: unknown;
        loan?: unknown;
        calculation?: unknown;
        verdict?: unknown;
      } | undefined;

      if (!body || !body.loan || typeof body.loan !== "object" || !body.calculation || typeof body.calculation !== "object") {
        res.status(400).json({ error: "Loan terms and calculated cost are required to translate the summary." });
        return;
      }

      const language = normalizeLanguage(body.language);
      const langMeta = getLanguageInstructions(language);
      const loan = normalizeLoanPayload(body.loan as Record<string, unknown>);
      const calcRaw = body.calculation as Record<string, unknown>;
      const verdictRaw = body.verdict && typeof body.verdict === "object"
        ? (body.verdict as Record<string, unknown>)
        : null;

      const ai = getGeminiClient();

      const localizeSchema = {
        type: "object",
        properties: {
          cost_summary: {
            type: "string",
            description: "2-3 very simple sentences explaining how much money you receive, total repaid, extra paid, and true yearly rate in words a shopkeeper understands.",
          },
          verdict_summary: {
            type: "string",
            description: "1 short plain-language sentence summarizing the verdict (empty string if verdict not provided).",
          },
          reasons: {
            type: "array",
            items: { type: "string" },
            description: "Translated plain-language verdict reasons (exactly matching the count of input reasons, or empty array if verdict not provided).",
          },
        },
        required: ["cost_summary", "verdict_summary", "reasons"],
      };

      const systemInstruction = `You are a friendly financial explainer for Karz Kavach (Loan Shield).
Language requirement: ${langMeta.label}.
${langMeta.style}

Strict accuracy rules:
- EVERY single number, amount, percentage, currency symbol, and month count MUST stay 100% IDENTICAL to the provided input data. NEVER round differently, NEVER alter a digit, NEVER invent new numbers. Only change the wording around the numbers.
- Explain in very simple words a local shopkeeper understands immediately (for example: cash in hand, total paid back, extra money above loan, yearly cost).
- Return strictly valid JSON matching the schema.`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: systemInstruction,
        store: false,
        input: [
          {
            type: "text",
            text: `Write the plain-language real cost summary${verdictRaw ? " and translate the verdict summary & 3 reasons" : ""} into ${langMeta.label}, keeping EVERY number strictly identical:\n${JSON.stringify(
              {
                extracted_loan: loan,
                calculated_numbers: {
                  currency_symbol: calcRaw.currency_symbol ?? "₹",
                  principal_amount: calcRaw.principal_amount ?? null,
                  upfront_fees_total: calcRaw.upfront_fees_total ?? 0,
                  net_disbursed_amount: calcRaw.net_disbursed_amount ?? null,
                  emi_amount_used: calcRaw.emi_amount_used ?? null,
                  tenure_months_used: calcRaw.tenure_months_used ?? null,
                  total_amount_repaid: calcRaw.total_amount_repaid ?? null,
                  total_extra_paid: calcRaw.total_extra_paid ?? null,
                  advertised_rate_label: calcRaw.advertised_rate_label ?? null,
                  true_apr_percent: calcRaw.true_apr_percent ?? null,
                  comparison_line: calcRaw.comparison_line ?? null,
                },
                verdict: verdictRaw
                  ? {
                      verdict: verdictRaw.verdict ?? null,
                      summary: verdictRaw.summary ?? "",
                      reasons: Array.isArray(verdictRaw.reasons) ? verdictRaw.reasons : [],
                    }
                  : null,
              },
              null,
              2
            )}`,
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: localizeSchema,
        },
      });

      const rawOutput = interaction.output_text ?? "";
      if (!rawOutput.trim()) {
        res.status(502).json({ error: "Could not generate the summary in the selected language." });
        return;
      }

      const parsed = parseJsonResponse(rawOutput);
      const reasons = Array.isArray(parsed.reasons)
        ? parsed.reasons
            .map((r) => (typeof r === "string" ? r.trim() : ""))
            .filter(Boolean)
            .slice(0, 3)
        : [];

      res.json({
        localized: {
          language,
          cost_summary: cleanNullableString(parsed.cost_summary) ?? "",
          verdict_summary: cleanNullableString(parsed.verdict_summary) ?? "",
          reasons,
        },
      });
    } catch (error) {
      const details = extractErrorDetails(error);
      console.error("[localize-summary] error:", error);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post("/api/voice-qa", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        audioBase64?: unknown;
        mimeType?: unknown;
        loan?: unknown;
        calculation?: unknown;
        language?: unknown;
      } | undefined;

      if (!body || typeof body.audioBase64 !== "string" || typeof body.mimeType !== "string") {
        res.status(400).json({ error: "Please record a voice question first." });
        return;
      }
      if (!body.loan || typeof body.loan !== "object" || Array.isArray(body.loan)) {
        res.status(400).json({ error: "Extracted loan details are required before asking a question." });
        return;
      }

      const base64Audio = body.audioBase64.includes(",")
        ? body.audioBase64.split(",").slice(1).join(",").trim()
        : body.audioBase64.trim();

      if (!base64Audio || base64Audio.length < 32) {
        res.status(400).json({ error: "The recorded audio appears empty. Please speak clearly and try again." });
        return;
      }
      if (base64Audio.length > 10 * 1024 * 1024) {
        res.status(413).json({ error: "Voice recording is too long. Please keep your question under 30 seconds." });
        return;
      }

      const mimeType = body.mimeType.split(";")[0].trim().toLowerCase() || "audio/webm";
      const loan = normalizeLoanPayload(body.loan as Record<string, unknown>);
      const calculation = body.calculation && typeof body.calculation === "object" ? body.calculation : null;
      const fallbackLang = normalizeLanguage(body.language);

      const audioAi = getAudioGeminiClient();
      const transcribeInteraction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: base64Audio,
            mime_type: mimeType,
          },
          {
            type: "text",
            text: "Transcribe this spoken question verbatim in its natural language (Hindi, Marathi, Hinglish, or English). Return only the transcript text.",
          },
        ],
        store: false,
      });

      const transcript = (transcribeInteraction.output_text ?? "").trim();
      if (!transcript) {
        res.status(422).json({
          error: "Could not hear a clear question in the recording. Please try speaking closer to the microphone.",
        });
        return;
      }

      const ai = getGeminiClient();
      const qaSchema = {
        type: "object",
        properties: {
          detected_language: {
            type: "string",
            description: 'Detected language of the spoken question (e.g. "Hindi", "Marathi", "Hinglish", or "English").',
          },
          answer: {
            type: "string",
            description: "Short, crystal-clear answer in the exact same language as the question, using only the extracted loan terms and calculated numbers.",
          },
        },
        required: ["detected_language", "answer"],
      };

      const qaSystemInstruction = `You are a helpful loan explainer for Karz Kavach (Loan Shield).
Answer the user's spoken question ONLY using the extracted loan terms and calculated numbers provided below.

Critical rules:
1. Reply in the EXACT SAME LANGUAGE as the user's question (if asked in Hindi, answer in simple Hindi; Marathi -> simple Marathi; Hinglish -> simple Hinglish in Roman letters; English -> simple English). If the language is ambiguous, use ${fallbackLang}.
2. Keep the language super simple — words a small shopkeeper understands right away. Keep it short (2–3 concise sentences).
3. Use ONLY numbers from the provided extracted loan data and calculated results. NEVER guess, invent, or recalculate different numbers. Every number MUST stay exact (standard digits 0-9).
4. If the question asks for information NOT present in the extracted terms or calculated numbers, clearly state in the same language that this detail is not shown in the document.`;

      const answerInteraction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: qaSystemInstruction,
        store: false,
        input: [
          {
            type: "text",
            text: `User's spoken question: "${transcript}"\n\nExtracted loan terms:\n${JSON.stringify(
              loan,
              null,
              2
            )}\n\nCalculated real cost:\n${JSON.stringify(calculation, null, 2)}`,
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: qaSchema,
        },
      });

      const rawAnswer = answerInteraction.output_text ?? "";
      if (!rawAnswer.trim()) {
        res.status(502).json({ error: "Could not generate an answer right now. Please try again." });
        return;
      }

      const parsedAnswer = parseJsonResponse(rawAnswer);

      res.json({
        result: {
          question_transcript: transcript,
          detected_language: cleanNullableString(parsedAnswer.detected_language) ?? fallbackLang,
          answer: cleanNullableString(parsedAnswer.answer) ?? "",
        },
      });
    } catch (error) {
      const details = extractErrorDetails(error);
      console.error("[voice-qa] error:", error);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post("/api/tts", async (req: Request, res: Response) => {
    try {
      const body = req.body as { text?: unknown; language?: unknown } | undefined;
      const text = cleanNullableString(body?.text);
      if (!text) {
        res.status(400).json({ error: "No text provided to read aloud." });
        return;
      }
      if (text.length > 2000) {
        res.status(400).json({ error: "Text is too long to read aloud in one clip." });
        return;
      }

      const language = normalizeLanguage(body?.language);
      const langMeta = getLanguageInstructions(language);

      const audioAi = getAudioGeminiClient();
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text,
            annotations: [
              {
                type: "speech_metadata",
                style: "Warm, calm, clear, slow enough for easy understanding",
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: langMeta.bcp47,
              voice: "Kore",
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "Gemini text-to-speech did not return audio. Please try again." });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
      });
    } catch (error) {
      const details = extractErrorDetails(error);
      console.error("[tts] error:", error);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post("/api/draft-letter", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        type?: unknown;
        language?: unknown;
        loan?: unknown;
        calculation?: unknown;
        verdict?: unknown;
        lenderCheck?: unknown;
      } | undefined;

      const draftType = body?.type === "complaint" ? "complaint" : body?.type === "negotiation" ? "negotiation" : null;
      if (!draftType) {
        res.status(400).json({ error: 'Draft type must be "negotiation" or "complaint".' });
        return;
      }
      if (!body || !body.loan || typeof body.loan !== "object" || !body.calculation || typeof body.calculation !== "object") {
        res.status(400).json({ error: "Extracted loan details and real cost calculation are required." });
        return;
      }

      const language = normalizeLanguage(body.language);
      const langMeta = getLanguageInstructions(language);
      const loan = normalizeLoanPayload(body.loan as Record<string, unknown>);
      const calcRaw = body.calculation as Record<string, unknown>;
      const verdictRaw = body.verdict && typeof body.verdict === "object" ? body.verdict : null;
      const lenderRaw = body.lenderCheck && typeof body.lenderCheck === "object" ? body.lenderCheck : null;

      const ai = getGeminiClient();

      const draftSchema = {
        type: "object",
        properties: {
          subject: {
            type: "string",
            description: "Clear, concise subject line for the message or complaint.",
          },
          body: {
            type: "string",
            description: "Complete ready-to-send message or formal complaint body with clean paragraph breaks.",
          },
        },
        required: ["subject", "body"],
      };

      const roleInstructions =
        draftType === "negotiation"
          ? `Write a polite, firm, respectful negotiation message to the lender asking them to waive or reduce the processing fee and late payment penalty, while citing the calculated real APR compared with the advertised rate.
- Keep it concise, calm, and ready to send via email, app chat, or WhatsApp.
- Clearly mention the actual extracted loan amount, processing fee, late penalty terms (if stated), advertised rate, and real APR.
- If a fee/penalty is missing (null), do not invent an amount for it; refer to it generally only if appropriate or focus on what is actually stated.
- Use simple bracketed placeholders only for personal borrower details you do not have (e.g., [Your Name], [Loan / Application ID], [Phone Number]).`
          : `Write a formal, structured grievance complaint suitable for submitting on the Reserve Bank of India (RBI) Complaint Management System (CMS) portal (cms.rbi.org.in).
- Clearly list the lender name (and registration/CIN/RBI license info if extracted, or explicitly state it was not shown on the document).
- List every problematic term present in the actual data:
  1. Real APR vs advertised interest rate (exact comparison numbers).
  2. Upfront fee deductions from the loan amount and net amount actually received.
  3. Penalty / late payment / bounce charges as written.
  4. Prepayment / foreclosure / lock-in restrictions (if mentioned in other_fees or terms; otherwise state clearly if not disclosed).
- Clearly state the relief requested (review/refund of excessive charges, written Key Fact Statement disclosure, and fair pricing).
- Use simple bracketed placeholders only for personal borrower details you do not have (e.g., [Your Full Name], [Loan Account / Application ID], [Disbursement Date], [Contact Number / Email]).`;

      const systemInstruction = `You are a borrower-advocacy drafting assistant for Karz Kavach (Loan Shield).
Language requirement: ${langMeta.label}.
${langMeta.style}

${roleInstructions}

Strict accuracy rules:
- EVERY single number, amount, percentage, currency symbol, and month count MUST stay 100% IDENTICAL to the provided data. NEVER invent numbers, dates, addresses, or registration IDs.
- Use standard Arabic digits (0-9, ₹, %).
- Do not include markdown bold/asterisks inside the drafted text so it pastes cleanly into email, WhatsApp, or the RBI portal.
- Use actual newline characters (\n\n) between salutation, sections, numbered points, and closing signature for clean readability.
- Return strictly valid JSON matching the schema.`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: systemInstruction,
        store: false,
        input: [
          {
            type: "text",
            text: `Draft a ${draftType === "negotiation" ? "polite negotiation message to the lender" : "formal RBI portal complaint"} in ${langMeta.label} using ONLY these actual extracted values and calculated results:\n${JSON.stringify(
              {
                extracted_loan: loan,
                calculated_real_cost: {
                  currency_symbol: calcRaw.currency_symbol ?? "₹",
                  principal_amount: calcRaw.principal_amount ?? null,
                  upfront_fees_total: calcRaw.upfront_fees_total ?? 0,
                  net_disbursed_amount: calcRaw.net_disbursed_amount ?? null,
                  emi_amount_used: calcRaw.emi_amount_used ?? null,
                  tenure_months_used: calcRaw.tenure_months_used ?? null,
                  total_amount_repaid: calcRaw.total_amount_repaid ?? null,
                  total_extra_paid: calcRaw.total_extra_paid ?? null,
                  advertised_rate_label: calcRaw.advertised_rate_label ?? null,
                  true_apr_percent: calcRaw.true_apr_percent ?? null,
                  comparison_line: calcRaw.comparison_line ?? null,
                },
                verdict: verdictRaw,
                lender_verification: lenderRaw,
              },
              null,
              2
            )}`,
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: draftSchema,
        },
      });

      const rawOutput = interaction.output_text ?? "";
      if (!rawOutput.trim()) {
        res.status(502).json({ error: "Gemini did not return a draft. Please try again." });
        return;
      }

      const parsed = parseJsonResponse(rawOutput);
      const subject = cleanNullableString(parsed.subject) ?? "";
      const draftBody = cleanNullableString(parsed.body) ?? "";
      if (!draftBody) {
        res.status(502).json({ error: "The generated draft was empty. Please try again." });
        return;
      }

      res.json({
        draft: {
          type: draftType,
          language,
          subject,
          body: draftBody,
        },
      });
    } catch (error) {
      const details = extractErrorDetails(error);
      console.error("[draft-letter] error:", error);
      res.status(details.status).json({ error: details.message });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    app.use("*", async (req: Request, res: Response, next) => {
      if (req.originalUrl.startsWith("/api/")) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, "index.html");
        const template = fs.readFileSync(indexPath, "utf-8");
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ "Content-Type": "text/html" }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Karz Kavach server running on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

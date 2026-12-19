import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  FileText,
  Loader2,
  Lock,
  Maximize2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { CameraCaptureModal } from './components/CameraCaptureModal';
import { DraftLetterPanel } from './components/DraftLetterPanel';
import type { ActiveDraftState } from './components/DraftLetterPanel';
import { ExtractionTable } from './components/ExtractionTable';
import { LanguageSelector } from './components/LanguageSelector';
import { LoanCheckPanel } from './components/LoanCheckPanel';
import { PlainSummaryCard } from './components/PlainSummaryCard';
import { ProcessingProgress } from './components/ProcessingProgress';
import type { ProgressStageStatus } from './components/ProcessingProgress';
import { RealCostPanel } from './components/RealCostPanel';
import { ShieldLogo } from './components/ShieldLogo';
import { UploadZone } from './components/UploadZone';
import { VerdictCard } from './components/VerdictCard';
import { VoiceQuestionPanel } from './components/VoiceQuestionPanel';
import type {
  ApiErrorResponse,
  CalculateRealCostResponse,
  CheckLenderResponse,
  CheckLoanVerdictResponse,
  DraftLetterResponse,
  DraftType,
  ExtractedLoanData,
  ExtractLoanResponse,
  LenderCheckResult,
  LoanVerdictResult,
  LocalizedSummaryResult,
  LocalizeSummaryResponse,
  RealCostCalculation,
  ScanRecord,
  SupportedLanguage,
  TtsResponse,
} from './types/loan';
import type { PreparedImage } from './utils/image';
import { formatFileSize, prepareImageForUpload } from './utils/image';
import { generateSampleLoanImageFile } from './utils/sampleLoan';

const HISTORY_STORAGE_KEY = 'karz_kavach_recent_scans_v1';
const MAX_HISTORY_ITEMS = 8;

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function toFriendlyErrorMessage(
  err: unknown,
  context: 'extract' | 'calc' | 'verdict' | 'lender' | 'localize' | 'draft' | 'tts',
  status?: number
): string {
  if (context === 'lender' && status === 429) {
    return 'Lender check temporarily unavailable, try again in a minute';
  }
  if (status === 429) {
    return 'Our service is busy right now (rate limit reached). Please wait a minute and tap Retry.';
  }
  if (err instanceof DOMException && err.name === 'AbortError') {
    if (context === 'extract') {
      return 'Reading this document took too long. Please check your connection or try a smaller, clearer photo.';
    }
    if (context === 'lender') {
      return 'Lender check timed out. Please tap Retry in a moment.';
    }
    return 'This step took too long and timed out. Please tap Retry.';
  }
  if (context === 'extract' && status && (status === 400 || status === 415 || status === 422)) {
    return 'We could not read this document clearly. Please upload a sharp, well-lit photo (JPEG, PNG, WebP, HEIC, or GIF under 8 MB).';
  }
  if (err instanceof Error && err.message.trim()) {
    const msg = err.message.trim();
    if (/rate limit|429|resource_exhausted|quota/i.test(msg)) {
      return context === 'lender'
        ? 'Lender check temporarily unavailable, try again in a minute'
        : 'Too many requests right now. Please wait a minute and tap Retry.';
    }
    if (/unreadable|could not read|not a valid|failed to parse|no loan/i.test(msg) && context === 'extract') {
      return 'We could not read loan details from this image. Try a clearer photo where all numbers and text are sharp.';
    }
    if (/failed to fetch|networkerror/i.test(msg)) {
      return 'Could not reach the server. Please check your internet connection and tap Retry.';
    }
    return msg;
  }
  if (context === 'lender') {
    return 'Lender check temporarily unavailable, try again in a minute';
  }
  return 'Something went wrong. Please tap Retry.';
}

function sanitizeScanRecord(record: ScanRecord): ScanRecord {
  const safeData: ExtractedLoanData = {
    lender_name: record.data?.lender_name ?? null,
    lender_name_source: record.data?.lender_name_source ?? null,
    lender_registration_info: record.data?.lender_registration_info ?? null,
    loan_amount: record.data?.loan_amount ?? null,
    interest_rate_text: record.data?.interest_rate_text ?? null,
    interest_type: record.data?.interest_type ?? null,
    tenure_months: record.data?.tenure_months ?? null,
    emi_amount: record.data?.emi_amount ?? null,
    processing_fee: record.data?.processing_fee ?? null,
    other_fees: record.data?.other_fees ?? null,
    late_penalty_terms: record.data?.late_penalty_terms ?? null,
  };

  return {
    id: record.id,
    scannedAt: record.scannedAt,
    fileName: record.fileName,
    data: safeData,
    calculation: record.calculation
      ? {
          ...record.calculation,
          execution_steps: [],
        }
      : null,
    verdict: record.verdict
      ? {
          verdict: record.verdict.verdict,
          reasons: Array.isArray(record.verdict.reasons) ? record.verdict.reasons : [],
          summary: record.verdict.summary,
        }
      : null,
    lenderCheck: record.lenderCheck
      ? {
          status: record.lenderCheck.status,
          lender_queried: record.lenderCheck.lender_queried,
          entity_type: record.lenderCheck.entity_type,
          summary: record.lenderCheck.summary,
          sources: Array.isArray(record.lenderCheck.sources) ? record.lenderCheck.sources : [],
        }
      : null,
  };
}

function loadScanHistory(): ScanRecord[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .slice(0, MAX_HISTORY_ITEMS)
      .map((rec) => sanitizeScanRecord(rec as ScanRecord));
  } catch {
    return [];
  }
}

function saveScanHistory(records: ScanRecord[]) {
  try {
    if (records.length === 0) {
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
      return;
    }
    const sanitized = records.slice(0, MAX_HISTORY_ITEMS).map(sanitizeScanRecord);
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

const THREE_STEPS = [
  { number: '1', label: 'Snap the document' },
  { number: '2', label: 'See the real APR' },
  { number: '3', label: 'Get a verdict and a ready-to-send complaint' },
];

export default function App() {
  const [selectedImage, setSelectedImage] = useState<PreparedImage | null>(null);
  const [extractedData, setExtractedData] = useState<ExtractedLoanData | null>(null);
  const [activeFileName, setActiveFileName] = useState<string>('');
  const [activeScanId, setActiveScanId] = useState<string | null>(null);

  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [calculation, setCalculation] = useState<RealCostCalculation | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  const [verdict, setVerdict] = useState<LoanVerdictResult | null>(null);
  const [isVerdictLoading, setIsVerdictLoading] = useState(false);
  const [verdictError, setVerdictError] = useState<string | null>(null);

  const [lenderCheck, setLenderCheck] = useState<LenderCheckResult | null>(null);
  const [isLenderLoading, setIsLenderLoading] = useState(false);
  const [lenderError, setLenderError] = useState<string | null>(null);

  const [language, setLanguage] = useState<SupportedLanguage>('english');
  const [localized, setLocalized] = useState<LocalizedSummaryResult | null>(null);
  const [isLocalizing, setIsLocalizing] = useState(false);
  const [localizeError, setLocalizeError] = useState<string | null>(null);

  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);
  const [isTtsLoading, setIsTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const [activeDraft, setActiveDraft] = useState<ActiveDraftState | null>(null);
  const [draftingType, setDraftingType] = useState<DraftType | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isPreviewZoomed, setIsPreviewZoomed] = useState(false);
  const [isRunningSample, setIsRunningSample] = useState(false);
  const [history, setHistory] = useState<ScanRecord[]>([]);

  const lenderCacheRef = useRef<Map<string, LenderCheckResult>>(new Map());
  const localizedCacheRef = useRef<Map<string, LocalizedSummaryResult>>(new Map());
  const ttsCacheRef = useRef<Map<string, { base64: string; mimeType: string }>>(new Map());
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const localizeReqIdRef = useRef(0);

  useEffect(() => {
    setHistory(loadScanHistory());
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
    };
  }, []);

  const hasActiveSession = Boolean(selectedImage || extractedData || isExtracting || extractError);

  const stopAudio = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
      audioPlayerRef.current = null;
    }
    setActiveSpeechId(null);
    setIsTtsLoading(false);
    setTtsError(null);
  };

  const clearLocalization = () => {
    localizeReqIdRef.current += 1;
    stopAudio();
    setLocalized(null);
    setLocalizeError(null);
    setIsLocalizing(false);
  };

  const fetchLocalizedSummary = async (
    targetLang: SupportedLanguage,
    loanData: ExtractedLoanData,
    calcData: RealCostCalculation,
    verdictData: LoanVerdictResult | null,
    scanKey: string | null
  ) => {
    if (!calcData.computable) return;
    const verdictFlag = verdictData
      ? `${verdictData.verdict}:${verdictData.reasons.join('|')}`
      : 'no-verdict';
    const cacheKey = `${scanKey ?? 'live'}::${calcData.true_apr_percent ?? ''}::${verdictFlag}::${targetLang}`;
    const cached = localizedCacheRef.current.get(cacheKey);
    if (cached) {
      setLocalized(cached);
      setLocalizeError(null);
      setIsLocalizing(false);
      return;
    }

    const reqId = ++localizeReqIdRef.current;
    setIsLocalizing(true);
    setLocalizeError(null);
    try {
      const res = await fetchWithTimeout(
        '/api/localize-summary',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: targetLang,
            loan: loanData,
            calculation: calcData,
            verdict: verdictData,
          }),
        },
        30000
      );
      const payload = (await res.json()) as Partial<LocalizeSummaryResponse & ApiErrorResponse>;
      if (!res.ok || !payload.localized) {
        throw new Error(
          toFriendlyErrorMessage(
            new Error(payload.error || 'Could not translate the summary right now.'),
            'localize',
            res.status
          )
        );
      }
      localizedCacheRef.current.set(cacheKey, payload.localized);
      if (reqId === localizeReqIdRef.current) {
        setLocalized(payload.localized);
      }
    } catch (err) {
      if (reqId === localizeReqIdRef.current) {
        setLocalizeError(toFriendlyErrorMessage(err, 'localize'));
      }
    } finally {
      if (reqId === localizeReqIdRef.current) {
        setIsLocalizing(false);
      }
    }
  };

  const handleLanguageChange = (nextLang: SupportedLanguage) => {
    stopAudio();
    setLanguage(nextLang);
    if (extractedData && calculation && calculation.computable) {
      void fetchLocalizedSummary(nextLang, extractedData, calculation, verdict, activeScanId);
    }
  };

  const handleListenText = async (
    speechId: string,
    text: string,
    langOverride?: SupportedLanguage
  ) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    if (activeSpeechId === speechId) {
      stopAudio();
      return;
    }

    stopAudio();
    setActiveSpeechId(speechId);
    setTtsError(null);

    const effectiveLang = langOverride ?? language;
    const cacheKey = `${effectiveLang}::${cleanText}`;

    try {
      let clip = ttsCacheRef.current.get(cacheKey);
      if (!clip) {
        setIsTtsLoading(true);
        const res = await fetchWithTimeout(
          '/api/tts',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: cleanText, language: effectiveLang }),
          },
          30000
        );
        const payload = (await res.json()) as Partial<TtsResponse & ApiErrorResponse>;
        if (!res.ok || !payload.audioBase64) {
          throw new Error(
            toFriendlyErrorMessage(
              new Error(payload.error || 'Could not generate audio right now.'),
              'tts',
              res.status
            )
          );
        }
        clip = {
          base64: payload.audioBase64,
          mimeType: payload.mimeType || 'audio/wav',
        };
        ttsCacheRef.current.set(cacheKey, clip);
      }

      const audio = new Audio(`data:${clip.mimeType};base64,${clip.base64}`);
      audioPlayerRef.current = audio;
      audio.onended = () => {
        if (audioPlayerRef.current === audio) {
          audioPlayerRef.current = null;
        }
        setActiveSpeechId(null);
      };
      audio.onerror = () => {
        if (audioPlayerRef.current === audio) {
          audioPlayerRef.current = null;
        }
        setActiveSpeechId(null);
        setTtsError('Could not play the generated audio.');
      };
      setIsTtsLoading(false);
      await audio.play();
    } catch (err) {
      setIsTtsLoading(false);
      setActiveSpeechId(null);
      setTtsError(toFriendlyErrorMessage(err, 'tts'));
    }
  };

  const clearCheckResults = () => {
    setVerdict(null);
    setVerdictError(null);
    setIsVerdictLoading(false);
    setLenderCheck(null);
    setLenderError(null);
    setIsLenderLoading(false);
    setActiveDraft(null);
    setDraftingType(null);
    setDraftError(null);
    clearLocalization();
  };

  const handleGenerateDraft = async (type: DraftType) => {
    if (!extractedData || !calculation || draftingType !== null) return;
    setDraftingType(type);
    setDraftError(null);

    try {
      const res = await fetchWithTimeout(
        '/api/draft-letter',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type,
            language,
            loan: extractedData,
            calculation,
            verdict,
            lenderCheck,
          }),
        },
        30000
      );
      const payload = (await res.json()) as Partial<DraftLetterResponse & ApiErrorResponse>;
      if (!res.ok || !payload.draft) {
        throw new Error(
          toFriendlyErrorMessage(
            new Error(payload.error || 'Could not generate the draft right now. Please try again.'),
            'draft',
            res.status
          )
        );
      }
      setActiveDraft({
        type: payload.draft.type,
        language: payload.draft.language,
        subject: payload.draft.subject,
        body: payload.draft.body,
      });
    } catch (err) {
      setDraftError(toFriendlyErrorMessage(err, 'draft'));
    } finally {
      setDraftingType(null);
    }
  };

  const runExtraction = async (
    prepared: PreparedImage
  ): Promise<{ data: ExtractedLoanData; scanId: string } | null> => {
    setIsExtracting(true);
    setExtractError(null);
    setExtractedData(null);
    setCalculation(null);
    setCalcError(null);
    clearCheckResults();

    try {
      const response = await fetchWithTimeout(
        '/api/extract-loan',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: prepared.base64,
            mimeType: prepared.mimeType,
            fileName: prepared.fileName,
          }),
        },
        45000
      );

      const payload = (await response.json()) as Partial<ExtractLoanResponse & ApiErrorResponse>;
      if (!response.ok || !payload.data) {
        throw new Error(
          toFriendlyErrorMessage(
            new Error(
              payload.error ||
                'Could not extract loan details from this image. Please upload a clearer photo.'
            ),
            'extract',
            response.status
          )
        );
      }

      setExtractedData(payload.data);

      const recordId = `scan-${Date.now()}`;
      setActiveScanId(recordId);
      const newRecord: ScanRecord = {
        id: recordId,
        scannedAt: new Date().toISOString(),
        fileName: prepared.fileName,
        data: payload.data,
        calculation: null,
      };

      setHistory((prev) => {
        const next = [newRecord, ...prev].slice(0, MAX_HISTORY_ITEMS);
        saveScanHistory(next);
        return next;
      });
      return { data: payload.data, scanId: recordId };
    } catch (err) {
      setExtractError(toFriendlyErrorMessage(err, 'extract'));
      return null;
    } finally {
      setIsExtracting(false);
    }
  };

  const runRealCostCalculation = async (
    loanData: ExtractedLoanData,
    targetScanId: string | null
  ): Promise<RealCostCalculation | null> => {
    setIsCalculating(true);
    setCalcError(null);
    clearCheckResults();

    try {
      const response = await fetchWithTimeout(
        '/api/calculate-real-cost',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ loan: loanData }),
        },
        45000
      );

      const payload = (await response.json()) as Partial<
        CalculateRealCostResponse & ApiErrorResponse
      >;
      if (!response.ok || !payload.calculation) {
        throw new Error(
          toFriendlyErrorMessage(
            new Error(payload.error || 'Could not calculate the true APR right now. Please try again.'),
            'calc',
            response.status
          )
        );
      }

      setCalculation(payload.calculation);

      if (targetScanId) {
        setHistory((prev) => {
          const next = prev.map((rec) =>
            rec.id === targetScanId
              ? { ...rec, calculation: payload.calculation, verdict: null, lenderCheck: null }
              : rec
          );
          saveScanHistory(next);
          return next;
        });
      }

      if (payload.calculation.computable) {
        void fetchLocalizedSummary(language, loanData, payload.calculation, null, targetScanId);
      }
      return payload.calculation;
    } catch (err) {
      setCalcError(toFriendlyErrorMessage(err, 'calc'));
      return null;
    } finally {
      setIsCalculating(false);
    }
  };

  const runLenderLookup = async (loanData: ExtractedLoanData, targetScanId: string | null) => {
    const rawName = loanData.lender_name?.trim() || '';
    const cacheKey = rawName ? rawName.toLowerCase().replace(/\s+/g, ' ') : '';

    if (cacheKey) {
      const cached = lenderCacheRef.current.get(cacheKey);
      if (cached) {
        setLenderCheck(cached);
        setLenderError(null);
        setIsLenderLoading(false);
        if (targetScanId) {
          setHistory((prev) => {
            const next = prev.map((rec) =>
              rec.id === targetScanId ? { ...rec, lenderCheck: cached } : rec
            );
            saveScanHistory(next);
            return next;
          });
        }
        return;
      }
    }

    setIsLenderLoading(true);
    setLenderError(null);

    try {
      const res = await fetchWithTimeout(
        '/api/check-lender',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lender_name: loanData.lender_name,
            lender_registration_info: loanData.lender_registration_info,
          }),
        },
        45000
      );
      const payload = (await res.json()) as Partial<CheckLenderResponse & ApiErrorResponse>;
      if (res.status === 429) {
        throw new Error(
          payload.error || 'Lender check temporarily unavailable, try again in a minute'
        );
      }
      if (!res.ok || !payload.lenderCheck) {
        throw new Error(
          toFriendlyErrorMessage(
            new Error(payload.error || 'Lender check temporarily unavailable, try again in a minute'),
            'lender',
            res.status
          )
        );
      }

      if (cacheKey) {
        lenderCacheRef.current.set(cacheKey, payload.lenderCheck);
      }
      setLenderCheck(payload.lenderCheck);
      if (targetScanId) {
        setHistory((prev) => {
          const next = prev.map((rec) =>
            rec.id === targetScanId ? { ...rec, lenderCheck: payload.lenderCheck } : rec
          );
          saveScanHistory(next);
          return next;
        });
      }
    } catch (err) {
      setLenderError(toFriendlyErrorMessage(err, 'lender'));
    } finally {
      setIsLenderLoading(false);
    }
  };

  const runLoanCheckFlow = async (
    currentLoan: ExtractedLoanData,
    currentCalc: RealCostCalculation,
    currentScanId: string | null
  ) => {
    setIsVerdictLoading(true);
    setVerdictError(null);
    setIsLenderLoading(true);
    setLenderError(null);

    const runVerdict = async () => {
      try {
        const res = await fetchWithTimeout(
          '/api/check-loan-verdict',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ loan: currentLoan, calculation: currentCalc }),
          },
          30000
        );
        const payload = (await res.json()) as Partial<CheckLoanVerdictResponse & ApiErrorResponse>;
        if (!res.ok || !payload.verdict) {
          throw new Error(
            toFriendlyErrorMessage(
              new Error(payload.error || 'Could not evaluate this loan verdict.'),
              'verdict',
              res.status
            )
          );
        }
        setVerdict(payload.verdict);
        if (currentScanId) {
          setHistory((prev) => {
            const next = prev.map((rec) =>
              rec.id === currentScanId ? { ...rec, verdict: payload.verdict } : rec
            );
            saveScanHistory(next);
            return next;
          });
        }
        if (currentCalc.computable) {
          void fetchLocalizedSummary(
            language,
            currentLoan,
            currentCalc,
            payload.verdict,
            currentScanId
          );
        }
      } catch (err) {
        setVerdictError(toFriendlyErrorMessage(err, 'verdict'));
      } finally {
        setIsVerdictLoading(false);
      }
    };

    // Run verdict first so the top verdict card appears immediately,
    // then run the separate Google Search lender check without blocking the verdict.
    await runVerdict();
    void runLenderLookup(currentLoan, currentScanId);
  };

  const runFullPipeline = async (prepared: PreparedImage) => {
    const extracted = await runExtraction(prepared);
    if (!extracted) return;

    const calc = await runRealCostCalculation(extracted.data, extracted.scanId);
    if (!calc || !calc.computable) return;

    await runLoanCheckFlow(extracted.data, calc, extracted.scanId);
  };

  const handleFileSelected = async (file: File) => {
    setExtractError(null);
    setCalculation(null);
    setCalcError(null);
    clearCheckResults();
    try {
      const prepared = await prepareImageForUpload(file);
      setSelectedImage(prepared);
      setActiveFileName(prepared.fileName);
      setActiveScanId(null);
      await runFullPipeline(prepared);
    } catch (err) {
      setSelectedImage(null);
      setExtractedData(null);
      setExtractError(
        err instanceof Error
          ? err.message
          : 'Unable to process this image file. Use JPEG, PNG, WebP, HEIC, or GIF under 8 MB.'
      );
    }
  };

  const handleCalculateRealCost = async () => {
    if (!extractedData || isCalculating) return;
    await runRealCostCalculation(extractedData, activeScanId);
  };

  const handleCheckLoan = async () => {
    if (!extractedData || !calculation || isVerdictLoading || isLenderLoading) return;
    await runLoanCheckFlow(extractedData, calculation, activeScanId);
  };

  const handleTrySampleLoan = async () => {
    if (isRunningSample || isExtracting) return;
    setIsRunningSample(true);
    setExtractError(null);
    setCalculation(null);
    setCalcError(null);
    clearCheckResults();

    try {
      const sampleFile = await generateSampleLoanImageFile();
      const prepared = await prepareImageForUpload(sampleFile);
      setSelectedImage(prepared);
      setActiveFileName('sample-loan-offer.png');
      setActiveScanId(null);
      await runFullPipeline(prepared);
    } catch (err) {
      setExtractError(toFriendlyErrorMessage(err, 'extract'));
    } finally {
      setIsRunningSample(false);
    }
  };

  const handleRetryLender = () => {
    if (!extractedData || isLenderLoading) return;
    void runLenderLookup(extractedData, activeScanId);
  };

  const handleRetryVerdict = () => {
    if (!extractedData || !calculation || isVerdictLoading) return;
    void runLoanCheckFlow(extractedData, calculation, activeScanId);
  };

  const handleReset = () => {
    setSelectedImage(null);
    setExtractedData(null);
    setActiveFileName('');
    setActiveScanId(null);
    setExtractError(null);
    setCalculation(null);
    setCalcError(null);
    clearCheckResults();
    setIsExtracting(false);
    setIsCalculating(false);
    setIsPreviewZoomed(false);
  };

  const handleOpenHistoryRecord = (record: ScanRecord) => {
    setSelectedImage(null);
    setExtractedData(record.data);
    setActiveFileName(record.fileName);
    setActiveScanId(record.id);
    setExtractError(null);
    setCalculation(record.calculation ?? null);
    setCalcError(null);
    setVerdict(record.verdict ?? null);
    setVerdictError(null);
    setIsVerdictLoading(false);
    setLenderCheck(record.lenderCheck ?? null);
    setLenderError(null);
    setIsLenderLoading(false);
    setActiveDraft(null);
    setDraftingType(null);
    setDraftError(null);
    clearLocalization();
    if (record.calculation && record.calculation.computable) {
      void fetchLocalizedSummary(
        language,
        record.data,
        record.calculation,
        record.verdict ?? null,
        record.id
      );
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteHistoryRecord = (id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveScanHistory(next);
      return next;
    });
    if (activeScanId === id) {
      setActiveScanId(null);
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveScanHistory([]);
  };

  // Compute progress tracker statuses
  const readingStatus: ProgressStageStatus = isExtracting
    ? 'active'
    : extractError
      ? 'error'
      : extractedData
        ? 'done'
        : 'pending';

  const calculatingStatus: ProgressStageStatus = isCalculating
    ? 'active'
    : calcError
      ? 'error'
      : calculation
        ? 'done'
        : 'pending';

  const lenderStatus: ProgressStageStatus = isLenderLoading
    ? 'active'
    : lenderError
      ? 'error'
      : lenderCheck
        ? 'done'
        : 'pending';

  const isPipelineActive = isExtracting || isCalculating || isVerdictLoading || isLenderLoading;

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F8F9] text-[#0F1E26]">
      {/* Clean single-row header */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#DCE5E9] pt-safe">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2.5 min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E5A71] rounded-lg"
          >
            <ShieldLogo className="w-8 h-8 shrink-0" />
            <span className="font-display text-base sm:text-[17px] font-bold tracking-tight text-[#0F1E26]">
              Karz Kavach
            </span>
          </button>

          {hasActiveSession && (
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0E5A71] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#0A4354] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>New scan</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-safe">
        {!hasActiveSession ? (
          <div className="max-w-2xl mx-auto space-y-7 sm:space-y-9">
            {/* Hero */}
            <div className="space-y-4 text-center pt-1 sm:pt-3">
              <div className="flex justify-center">
                <ShieldLogo className="w-16 h-16 sm:w-20 sm:h-20 drop-shadow-sm" />
              </div>
              <div className="space-y-2.5">
                <h1 className="font-display text-[clamp(1.85rem,4.6vw,2.75rem)] font-extrabold tracking-tight text-[#0F1E26] leading-[1.12] [text-wrap:balance]">
                  See the real cost of a loan before you sign.
                </h1>
                <p className="text-sm sm:text-base text-[#415560] leading-relaxed max-w-[54ch] mx-auto">
                  Spot hidden fees, calculate the true APR, check the lender, and get a plain-language verdict in your language.
                </p>
              </div>

              {/* Language selector directly under headline */}
              <div className="flex justify-center pt-1">
                <LanguageSelector
                  value={language}
                  onChange={handleLanguageChange}
                  fullWidthOnMobile
                />
              </div>
            </div>

            {/* Primary Upload / Camera card + Try sample loan */}
            <div className="space-y-4">
              <UploadZone
                onFileSelected={handleFileSelected}
                onOpenLiveCamera={() => setIsCameraOpen(true)}
                disabled={isRunningSample}
              />

              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={handleTrySampleLoan}
                  disabled={isRunningSample}
                  className="w-full sm:w-auto min-h-[50px] px-7 py-3 rounded-xl bg-[#D97706] text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 hover:bg-[#B45309] active:scale-[0.99] transition-all disabled:opacity-60 shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isRunningSample ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Running sample loan…</span>
                    </>
                  ) : (
                    <>
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>Try with a sample loan</span>
                    </>
                  )}
                </button>
                <p className="text-xs text-[#5F737E] text-center">
                  Runs a sample loan offer through the live scanner, APR calculator, verdict, and lender check.
                </p>
              </div>
            </div>

            {/* 3-step strip */}
            <section
              aria-label="How it works"
              className="card-elevated rounded-2xl p-4 sm:p-5"
            >
              <ol className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
                {THREE_STEPS.map((step) => (
                  <li key={step.number} className="flex items-center sm:items-start gap-3">
                    <span className="w-8 h-8 rounded-full bg-[#0E5A71] text-white text-sm font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {step.number}
                    </span>
                    <span className="text-sm font-semibold text-[#0F1E26] leading-snug sm:pt-1">
                      {step.label}
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            {/* Saved scan history — only shown after at least one completed scan */}
            {history.length > 0 && (
              <section aria-label="Recent scans" className="space-y-3">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="font-display text-sm font-bold text-[#0F1E26]">
                    Recent scans
                  </h2>
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="min-h-[36px] px-2 text-xs font-medium text-[#5F737E] hover:text-[#0F1E26] transition-colors cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>

                <div className="card-elevated rounded-2xl divide-y divide-[#EBF0F2] overflow-hidden">
                  {history.map((record) => {
                    const formattedDate = new Date(record.scannedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    });
                    return (
                      <div
                        key={record.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#F7FAFB] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenHistoryRecord(record)}
                          className="min-w-0 flex-1 text-left py-1 cursor-pointer"
                        >
                          <div className="text-sm font-semibold text-[#0F1E26] truncate">
                            {record.data.lender_name || record.fileName}
                          </div>
                          <div className="text-xs text-[#5F737E] mt-0.5 tabular-nums truncate">
                            {record.data.loan_amount ? `${record.data.loan_amount}` : 'Amount not stated'}
                            {record.data.interest_rate_text ? ` · ${record.data.interest_rate_text}` : ''}
                            {` · ${formattedDate}`}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHistoryRecord(record.id)}
                          aria-label={`Remove scan ${record.data.lender_name || record.fileName}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#5F737E] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : (
          /* Active document analysis workspace */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left column: Uploaded image preview & actions */}
            <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
              <div className="card-elevated rounded-2xl overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#EBF0F2]">
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-bold text-[#0F1E26] truncate">
                      {activeFileName || 'Uploaded document'}
                    </h2>
                    {selectedImage && (
                      <p className="text-[11px] text-[#5F737E] mt-0.5 tabular-nums">
                        {selectedImage.width > 0 && `${selectedImage.width} × ${selectedImage.height} px · `}
                        {formatFileSize(selectedImage.originalSizeBytes)}
                      </p>
                    )}
                  </div>
                  {selectedImage && (
                    <button
                      type="button"
                      onClick={() => setIsPreviewZoomed(true)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#415560] hover:text-[#0F1E26] hover:bg-[#EBF4F7] transition-colors shrink-0 cursor-pointer"
                      aria-label="Inspect full-size image"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {selectedImage ? (
                  <button
                    type="button"
                    onClick={() => setIsPreviewZoomed(true)}
                    className="block w-full bg-[#EEF4F6] text-left cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0E5A71]"
                  >
                    <img
                      src={selectedImage.dataUrl}
                      alt={`Uploaded loan document: ${activeFileName}`}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[340px] lg:max-h-[540px] object-contain mx-auto"
                    />
                  </button>
                ) : (
                  <div className="px-5 py-8 text-center bg-[#F7FAFB] text-xs text-[#5F737E]">
                    Opened from saved scan history. The original image is not stored.
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-[#EBF0F2] bg-[#F7FAFB]">
                  {selectedImage ? (
                    <button
                      type="button"
                      onClick={() => void runFullPipeline(selectedImage)}
                      disabled={isPipelineActive}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-[#C7D7DE] text-[#0F1E26] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#EBF4F7] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Re-scan</span>
                    </button>
                  ) : (
                    <span className="text-xs text-[#5F737E]">Saved record</span>
                  )}

                  <button
                    type="button"
                    onClick={handleReset}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium text-[#415560] hover:text-[#0F1E26] hover:bg-[#E8F1F4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Upload another
                  </button>
                </div>
              </div>

              <div className="hidden lg:flex items-start gap-2 px-1 text-[11px] text-[#5F737E] leading-relaxed">
                <Lock className="w-3.5 h-3.5 text-[#0E5A71] shrink-0 mt-0.5" />
                <span>Your document is sent to Gemini only to produce this result and is not saved on our servers. Recent scans are kept only on your own device.</span>
              </div>
            </aside>

            {/* Right column: Progress -> Verdict -> APR Bar -> Summary -> Details Table -> Lender Check -> Voice Q&A */}
            <div className="lg:col-span-7 space-y-6">
              {(isPipelineActive || Boolean(extractedData && !extractError)) && (
                <ProcessingProgress
                  readingStatus={readingStatus}
                  calculatingStatus={calculatingStatus}
                  lenderStatus={lenderStatus}
                />
              )}

              {extractError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-4 sm:px-6 flex items-start gap-3 shadow-xs animate-fade-in"
                >
                  <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
                  <div className="space-y-2.5 min-w-0 flex-1">
                    <h2 className="font-display text-sm sm:text-base font-bold text-[#7F1D1D]">
                      Could not read document
                    </h2>
                    <p className="text-sm text-[#991B1B] leading-relaxed">{extractError}</p>
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {selectedImage && (
                        <button
                          type="button"
                          onClick={() => void runFullPipeline(selectedImage)}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#991B1B] transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Retry</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleReset}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-[#F5B7B1] text-[#7F1D1D] text-xs font-semibold hover:bg-[#FFF5F5] transition-colors cursor-pointer"
                      >
                        Choose another photo
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Skeleton placeholder for top verdict card while extracting/calculating before verdict arrives */}
              {(isExtracting || isCalculating) && !verdict && !verdictError && (
                <section
                  aria-label="Preparing loan verdict"
                  aria-busy="true"
                  className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4 animate-fade-in"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-[#E8EFF2] animate-pulse shrink-0" />
                    <div className="space-y-2 flex-1">
                      <div className="h-3 w-24 rounded bg-[#EFF4F6] animate-pulse" />
                      <div className="h-7 w-40 rounded bg-[#E4ECEF] animate-pulse" />
                      <div className="h-4 w-3/4 rounded bg-[#EFF4F6] animate-pulse" />
                    </div>
                  </div>
                  <div className="space-y-2 pt-3 border-t border-[#EBF0F2]">
                    <div className="h-3.5 w-full rounded bg-[#EFF4F6] animate-pulse" />
                    <div className="h-3.5 w-5/6 rounded bg-[#EFF4F6] animate-pulse" />
                  </div>
                </section>
              )}

              {/* 1. Large colour-coded verdict card at the top */}
              <VerdictCard
                verdict={verdict}
                isLoading={isVerdictLoading}
                error={verdictError}
                onRetry={handleRetryVerdict}
                localizedSummary={localized?.verdict_summary ?? null}
                localizedReasons={localized?.reasons ?? null}
                isLocalizing={isLocalizing && Boolean(verdict)}
                draftActions={
                  <DraftLetterPanel
                    language={language}
                    activeDraft={activeDraft}
                    draftingType={draftingType}
                    draftError={draftError}
                    onGenerateDraft={handleGenerateDraft}
                    onDraftChange={(updated) =>
                      setActiveDraft((prev) => (prev ? { ...prev, ...updated } : prev))
                    }
                  />
                }
              />

              {/* 2. Advertised APR vs Real APR bar + cost breakdown */}
              <RealCostPanel
                calculation={calculation}
                isLoading={isCalculating}
                error={calcError}
                onRetry={handleCalculateRealCost}
                isCheckingLoan={isVerdictLoading || isLenderLoading}
                hasCheckedLoan={Boolean(verdict || lenderCheck)}
                onCheckLoan={handleCheckLoan}
                showCheckButton={Boolean(
                  calculation && calculation.computable && !verdict && !isVerdictLoading
                )}
              />

              {/* 3. Plain-language summary & Listen TTS */}
              {calculation && calculation.computable && (
                <PlainSummaryCard
                  language={language}
                  onLanguageChange={handleLanguageChange}
                  costSummary={localized?.cost_summary ?? null}
                  isLocalizing={isLocalizing}
                  localizeError={localizeError}
                  isSpeaking={activeSpeechId === 'simple-summary'}
                  isTtsLoading={isTtsLoading && activeSpeechId === 'simple-summary'}
                  ttsError={ttsError}
                  onListen={() => {
                    const summaryParts = [
                      localized?.cost_summary ?? '',
                      localized?.verdict_summary ?? '',
                    ].filter(Boolean);
                    if (summaryParts.length > 0) {
                      void handleListenText('simple-summary', summaryParts.join(' '), language);
                    }
                  }}
                />
              )}

              {/* 4. Details table */}
              {(isExtracting || extractedData) && (
                <ExtractionTable
                  data={extractedData}
                  isLoading={isExtracting}
                  isCalculating={isCalculating}
                  hasCalculation={Boolean(calculation)}
                  onCalculateRealCost={handleCalculateRealCost}
                />
              )}

              {/* 5. Lender check */}
              <LoanCheckPanel
                lenderCheck={lenderCheck}
                isLoading={isLenderLoading}
                error={lenderError}
                onRetry={handleRetryLender}
              />

              {/* 6. Ask a question by voice */}
              {!isExtracting && extractedData && (
                <VoiceQuestionPanel
                  loan={extractedData}
                  calculation={calculation}
                  language={language}
                  activeSpeechId={activeSpeechId}
                  isTtsLoading={isTtsLoading}
                  onListenText={handleListenText}
                />
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-[#DCE5E9] bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#5F737E]">
          <span>Your document is sent to Gemini only to produce this result and is not saved on our servers. Recent scans are kept only on your own device.</span>
          <span className="font-medium text-[#415560] shrink-0">
            Informational only, not financial or legal advice.
          </span>
        </div>
      </footer>

      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={handleFileSelected}
      />

      {/* Fullscreen image zoom lightbox */}
      {isPreviewZoomed && selectedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/92 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Full-size document preview"
          onClick={() => setIsPreviewZoomed(false)}
        >
          <div className="flex items-center justify-between px-4 h-14 border-b border-white/10 text-white shrink-0 pt-safe">
            <span className="text-sm font-medium truncate pr-4">{activeFileName}</span>
            <button
              type="button"
              onClick={() => setIsPreviewZoomed(false)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div
            className="flex-1 overflow-auto p-4 flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={selectedImage.dataUrl}
              alt={`Full-size preview of ${activeFileName}`}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain rounded"
            />
          </div>
        </div>
      )}
    </div>
  );
}

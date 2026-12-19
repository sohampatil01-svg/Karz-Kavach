export type InterestType = 'flat' | 'reducing' | null;

export type SupportedLanguage = 'english' | 'hindi' | 'marathi' | 'hinglish';

export interface LanguageOption {
  id: SupportedLanguage;
  label: string;
  nativeLabel: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { id: 'english', label: 'English', nativeLabel: 'English' },
  { id: 'hindi', label: 'Hindi', nativeLabel: 'हिंदी' },
  { id: 'marathi', label: 'Marathi', nativeLabel: 'मराठी' },
  { id: 'hinglish', label: 'Hinglish', nativeLabel: 'Hinglish' },
];

export interface ExtractedLoanData {
  lender_name: string | null;
  lender_name_source: string | null;
  lender_registration_info: string | null;
  loan_amount: string | number | null;
  interest_rate_text: string | null;
  interest_type: InterestType;
  tenure_months: number | string | null;
  emi_amount: string | number | null;
  processing_fee: string | number | null;
  other_fees: string | null;
  late_penalty_terms: string | null;
}

export interface CodeExecutionStepLog {
  code: string;
  language: string;
  output: string;
  isError: boolean;
}

export interface RealCostCalculation {
  computable: boolean;
  currency_symbol: string | null;
  principal_amount: number | null;
  upfront_fees_total: number | null;
  net_disbursed_amount: number | null;
  emi_amount_used: number | null;
  emi_was_derived: boolean;
  tenure_months_used: number | null;
  total_amount_repaid: number | null;
  total_interest_paid: number | null;
  total_extra_paid: number | null;
  advertised_rate_label: string | null;
  advertised_rate_percent: number | null;
  true_apr_percent: number | null;
  comparison_line: string | null;
  effective_annual_rate_percent: number | null;
  assumptions: string[];
  missing_inputs: string[];
  explanation: string | null;
  execution_steps: CodeExecutionStepLog[];
}

export type LoanVerdictLevel = 'Safe' | 'Risky' | 'Predatory';

export interface LoanVerdictResult {
  verdict: LoanVerdictLevel;
  reasons: string[];
  summary: string;
}

export type LenderVerificationStatus = 'Verified' | 'Could not verify' | 'Warning';

export interface SourceLink {
  url: string;
  title: string;
}

export interface LenderCheckResult {
  status: LenderVerificationStatus;
  lender_queried: string | null;
  entity_type: string | null;
  summary: string;
  sources: SourceLink[];
}

export interface LocalizedSummaryResult {
  language: SupportedLanguage;
  cost_summary: string;
  verdict_summary: string;
  reasons: string[];
}

export interface VoiceQAResult {
  question_transcript: string;
  detected_language: string;
  answer: string;
}

export interface ScanRecord {
  id: string;
  scannedAt: string;
  fileName: string;
  data: ExtractedLoanData;
  calculation?: RealCostCalculation | null;
  verdict?: LoanVerdictResult | null;
  lenderCheck?: LenderCheckResult | null;
}

export interface ExtractLoanResponse {
  data: ExtractedLoanData;
}

export interface CalculateRealCostResponse {
  calculation: RealCostCalculation;
}

export interface CheckLoanVerdictResponse {
  verdict: LoanVerdictResult;
}

export interface CheckLenderResponse {
  lenderCheck: LenderCheckResult;
}

export interface LocalizeSummaryResponse {
  localized: LocalizedSummaryResult;
}

export interface VoiceQAResponse {
  result: VoiceQAResult;
}

export interface TtsResponse {
  audioBase64: string;
  mimeType: string;
}

export type DraftType = 'negotiation' | 'complaint';

export interface DraftLetterResult {
  type: DraftType;
  language: SupportedLanguage;
  subject: string;
  body: string;
}

export interface DraftLetterResponse {
  draft: DraftLetterResult;
}

export interface ApiErrorResponse {
  error: string;
}

export interface FieldDefinition {
  key: keyof ExtractedLoanData;
  label: string;
  hint: string;
  isMono?: boolean;
  isLongText?: boolean;
}

export const LOAN_FIELDS: FieldDefinition[] = [
  {
    key: 'lender_name',
    label: 'Lender Name',
    hint: 'Bank, NBFC, or lending app name from logos, banners, stamps, or text',
  },
  {
    key: 'lender_name_source',
    label: 'Lender Name Source',
    hint: 'Where on the document the lender name was found',
  },
  {
    key: 'lender_registration_info',
    label: 'Lender Registration Info',
    hint: 'RBI license number, CIN, NBFC registration, or partner bank',
    isLongText: true,
  },
  {
    key: 'loan_amount',
    label: 'Loan Amount',
    hint: 'Principal amount sanctioned or disbursed',
    isMono: true,
  },
  {
    key: 'interest_rate_text',
    label: 'Interest Rate (as written)',
    hint: 'Exact rate text shown on the document',
    isMono: true,
  },
  {
    key: 'interest_type',
    label: 'Interest Type',
    hint: 'Flat or reducing balance, if stated',
  },
  {
    key: 'tenure_months',
    label: 'Tenure (months)',
    hint: 'Repayment duration converted to months',
    isMono: true,
  },
  {
    key: 'emi_amount',
    label: 'EMI Amount',
    hint: 'Scheduled installment amount',
    isMono: true,
  },
  {
    key: 'processing_fee',
    label: 'Processing Fee',
    hint: 'Upfront origination or processing charge',
    isMono: true,
  },
  {
    key: 'other_fees',
    label: 'Other Fees',
    hint: 'GST, stamp duty, insurance, convenience, or platform fees',
    isLongText: true,
  },
  {
    key: 'late_penalty_terms',
    label: 'Late Penalty Terms',
    hint: 'Overdue charges, bounce fees, or penal interest',
    isLongText: true,
  },
];

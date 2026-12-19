import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Mic, Square, Volume2 } from 'lucide-react';
import type {
  ApiErrorResponse,
  ExtractedLoanData,
  RealCostCalculation,
  SupportedLanguage,
  VoiceQAResponse,
  VoiceQAResult,
} from '../types/loan';

interface VoiceQuestionPanelProps {
  loan: ExtractedLoanData;
  calculation: RealCostCalculation | null;
  language: SupportedLanguage;
  activeSpeechId: string | null;
  isTtsLoading: boolean;
  onListenText: (id: string, text: string, languageOverride?: SupportedLanguage) => void;
}

function getPreferredAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return '';
}

function inferLanguageFromDetected(detected: string, fallback: SupportedLanguage): SupportedLanguage {
  const lower = detected.toLowerCase();
  if (lower.includes('marathi')) return 'marathi';
  if (lower.includes('hinglish')) return 'hinglish';
  if (lower.includes('hindi')) return 'hindi';
  if (lower.includes('english')) return 'english';
  return fallback;
}

export function VoiceQuestionPanel({
  loan,
  calculation,
  language,
  activeSpeechId,
  isTtsLoading,
  onListenText,
}: VoiceQuestionPanelProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VoiceQAResult | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const cleanupStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopTimer();
      cleanupStream();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  // Reset previous Q&A when a new loan document is loaded
  useEffect(() => {
    setResult(null);
    setError(null);
  }, [loan]);

  const submitAudio = async (blob: Blob, mimeType: string) => {
    setIsProcessing(true);
    setError(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result.split(',')[1] ?? '');
          } else {
            reject(new Error('Could not read recorded audio.'));
          }
        };
        reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
        reader.readAsDataURL(blob);
      });

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 35000);
      let res: Response;
      try {
        res = await fetch('/api/voice-qa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType,
            loan,
            calculation,
            language,
          }),
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeoutId);
      }

      const payload = (await res.json()) as Partial<VoiceQAResponse & ApiErrorResponse>;
      if (res.status === 429) {
        throw new Error('Too many requests right now. Please wait a moment and ask again.');
      }
      if (!res.ok || !payload.result) {
        throw new Error(payload.error || 'Could not answer your voice question right now.');
      }
      setResult(payload.result);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Answering took too long. Please try a shorter question.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to process your voice question. Please try again.'
        );
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = getPreferredAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stopTimer();
        cleanupStream();
        const effectiveMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: effectiveMime });
        chunksRef.current = [];
        setIsRecording(false);
        if (blob.size < 256) {
          setError('Recording was too short. Tap the microphone and ask your question.');
          return;
        }
        void submitAudio(blob, effectiveMime);
      };

      recorder.start();
      setElapsedSec(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          if (prev >= 29) {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
              mediaRecorderRef.current.stop();
            }
            return 30;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      cleanupStream();
      setError('Microphone permission was denied. Please allow microphone access and try again.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  const answerSpeechId = 'voice-qa-answer';
  const isSpeakingAnswer = activeSpeechId === answerSpeechId;
  const isLoadingAnswerSpeech = isTtsLoading && isSpeakingAnswer;

  const formattedTime = `0:${elapsedSec.toString().padStart(2, '0')}`;

  return (
    <section
      aria-label="Ask a question by voice"
      className="card-elevated rounded-2xl px-4 py-4 sm:px-6 sm:py-5 space-y-4 animate-fade-in"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-[#0F1E26] leading-snug">
            Ask a question by voice
          </h3>
          <p className="text-xs text-[#5F737E] mt-0.5 leading-relaxed">
            Speak in Hindi, Marathi, Hinglish, or English — for example, &ldquo;Isme kitna extra dena padega?&rdquo;
          </p>
        </div>

        <button
          type="button"
          onClick={isRecording ? stopRecording : startRecording}
          disabled={isProcessing}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
            isRecording
              ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
              : 'bg-[#0E5A71] text-white hover:bg-[#0A4354]'
          }`}
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Listening to question…</span>
            </>
          ) : isRecording ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current shrink-0" />
              <span className="tabular-nums">Stop ({formattedTime})</span>
            </>
          ) : (
            <>
              <Mic className="w-4 h-4 shrink-0" />
              <span>Ask by voice</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#991B1B]"
        >
          <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="pt-3 border-t border-[#EBF0F2] space-y-3">
          <div className="space-y-0.5">
            <p className="text-[11px] font-medium text-[#5F737E]">
              You asked
              {result.detected_language ? ` · ${result.detected_language}` : ''}
            </p>
            <p className="text-sm text-[#314A57] leading-relaxed">
              &ldquo;{result.question_transcript}&rdquo;
            </p>
          </div>

          <div className="rounded-xl bg-[#EBF4F7] border border-[#C7D7DE] px-4 py-3.5 space-y-2.5">
            <p className="text-sm text-[#0F1E26] leading-relaxed">
              {result.answer}
            </p>
            <button
              type="button"
              onClick={() =>
                onListenText(
                  answerSpeechId,
                  result.answer,
                  inferLanguageFromDetected(result.detected_language, language)
                )
              }
              disabled={isLoadingAnswerSpeech}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-[#C7D7DE] text-[#0E5A71] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F8F9] transition-colors cursor-pointer disabled:opacity-60"
            >
              {isLoadingAnswerSpeech ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Loading audio…</span>
                </>
              ) : isSpeakingAnswer ? (
                <>
                  <Square className="w-3 h-3 fill-current shrink-0" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Listen</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

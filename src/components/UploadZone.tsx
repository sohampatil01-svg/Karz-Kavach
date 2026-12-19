import { useRef, useState } from 'react';
import { Camera, Lock, Upload } from 'lucide-react';

interface UploadZoneProps {
  onFileSelected: (file: File) => void;
  onOpenLiveCamera: () => void;
  disabled?: boolean;
}

export function UploadZone({ onFileSelected, onOpenLiveCamera, disabled = false }: UploadZoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    onFileSelected(files[0]);
  };

  const handleCameraClick = () => {
    if (disabled) return;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      onOpenLiveCamera();
    } else {
      nativeCameraInputRef.current?.click();
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`card-elevated rounded-3xl px-5 py-8 sm:px-9 sm:py-10 text-center transition-all duration-150 ${
        isDragging
          ? 'ring-2 ring-[#0E5A71] bg-[#EBF4F7]/60'
          : 'border-dashed border-2 border-[#C7D7DE]'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/gif"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/gif"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="mx-auto max-w-md space-y-5">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FFF7E8] border border-[#F6DFB1] text-[#D97706] flex items-center justify-center shadow-xs">
          <Upload className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F1E26]">
            Upload or snap your loan document
          </h2>
          <p className="text-sm text-[#415560] leading-relaxed">
            Loan agreement, sanction letter, Key Fact Statement, EMI schedule, or lending-app screenshot.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleCameraClick}
            disabled={disabled}
            className="min-h-[50px] px-6 py-2.5 rounded-xl bg-[#0E5A71] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#0A4354] shadow-xs active:scale-[0.99] transition-all disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>Take photo</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
            className="min-h-[50px] px-6 py-2.5 rounded-xl bg-white border border-[#C7D7DE] text-[#0F1E26] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#F0F5F7] active:scale-[0.99] transition-all disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0 text-[#0E5A71]" />
            <span>Upload image</span>
          </button>
        </div>

        <div className="space-y-2 pt-1">
          <p className="text-xs text-[#5F737E]">
            JPEG, PNG, WebP, HEIC, or GIF
            <span aria-hidden="true" className="mx-1.5">·</span>
            Max 8 MB (large photos auto-compressed)
          </p>
          <p className="inline-flex items-start sm:items-center justify-center gap-1.5 text-xs text-[#0E5A71] leading-relaxed max-w-sm mx-auto">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0" />
            <span>Your document is sent to Gemini only to produce this result and is not saved on our servers. Recent scans are kept only on your own device.</span>
          </p>
        </div>
      </div>
    </div>
  );
}

import React, { useRef, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

interface StlImportModalProps {
  open: boolean;
  onClose: () => void;
  upperFilename: string;
  lowerFilename: string;
  customArticulatorName: string | null;
  onImportUpperStl: (file: File) => Promise<void>;
  onImportLowerStl: (file: File) => Promise<void>;
  onImportArticulatorStl: (file: File) => Promise<void>;
}

export const StlImportModal: React.FC<StlImportModalProps> = ({
  open,
  onClose,
  upperFilename,
  lowerFilename,
  customArticulatorName,
  onImportUpperStl,
  onImportLowerStl,
  onImportArticulatorStl,
}) => {
  const { pick } = useLanguage();
  const upperInputRef = useRef<HTMLInputElement | null>(null);
  const lowerInputRef = useRef<HTMLInputElement | null>(null);
  const articInputRef = useRef<HTMLInputElement | null>(null);

  const [busySlot, setBusySlot] = useState<'upper' | 'lower' | 'artic' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleFile = async (
    slot: 'upper' | 'lower' | 'artic',
    file: File | undefined,
    handler: (f: File) => Promise<void>
  ) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.stl')) {
      setErrorMsg(
        pick(
          '확장자가 .stl 인 바이너리 또는 ASCII STL 파일만 불러올 수 있습니다.',
          'Only binary or ASCII .stl files can be imported.'
        )
      );
      return;
    }
    setErrorMsg(null);
    setBusySlot(slot);
    try {
      await handler(file);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? pick(`STL 파싱 실패: ${err.message}`, `STL parsing failed: ${err.message}`)
          : pick('STL 파일을 읽는 중 오류가 발생했습니다.', 'An error occurred while reading the STL file.')
      );
    } finally {
      setBusySlot(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stl-import-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="w-full max-w-lg rounded-lg bg-[#141b24] border border-slate-700 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 id="stl-import-title" className="text-sm font-semibold text-slate-100">
            {pick('구강내 치아 및 교합기 STL 모델 불러오기', 'Import Intraoral & Articulator STL Models')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label={pick('닫기', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <p className="text-xs text-slate-400 leading-relaxed">
            {pick(
              '구강스캐너(Trios, Medit, iTero, Primescan 등)에서 추출한 상악·하악 STL 파일을 업로드하면 자동 단위 보정(mm) 및 상악 #16 · #26 · #11 · #21 기준점 자동 정렬이 준비됩니다.',
              'Upload upper and lower STL scans from intraoral scanners (Trios, Medit, iTero, Primescan, etc.) for automatic mm calibration and #16 · #26 · #11 · #21 landmark alignment.'
            )}
          </p>

          {errorMsg && (
            <div className="px-3 py-2 rounded bg-red-950/70 border border-red-700/60 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Upper Arch STL Slot */}
          <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-800/80">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100">
                {pick('상악 치아 모델 (Maxilla STL)', 'Upper Arch Model (Maxilla STL)')}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-400 truncate mt-0.5">
                {pick(`현재: ${upperFilename}`, `Current: ${upperFilename}`)}
              </div>
            </div>
            <input
              ref={upperInputRef}
              type="file"
              accept=".stl"
              className="hidden"
              onChange={(e) => {
                void handleFile('upper', e.target.files?.[0], onImportUpperStl);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => upperInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-sky-500 hover:bg-sky-400 text-[#071018] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              {busySlot === 'upper'
                ? pick('로딩 중...', 'Loading...')
                : pick('상악 STL 선택', 'Select Upper STL')}
            </button>
          </div>

          {/* Lower Arch STL Slot */}
          <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-800/80">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100">
                {pick('하악 치아 모델 (Mandible STL)', 'Lower Arch Model (Mandible STL)')}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-400 truncate mt-0.5">
                {pick(`현재: ${lowerFilename}`, `Current: ${lowerFilename}`)}
              </div>
            </div>
            <input
              ref={lowerInputRef}
              type="file"
              accept=".stl"
              className="hidden"
              onChange={(e) => {
                void handleFile('lower', e.target.files?.[0], onImportLowerStl);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => lowerInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-slate-700 hover:bg-slate-600 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              {busySlot === 'lower'
                ? pick('로딩 중...', 'Loading...')
                : pick('하악 STL 선택', 'Select Lower STL')}
            </button>
          </div>

          {/* Optional Custom Articulator STL Slot */}
          <div className="flex items-center justify-between gap-4 py-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100">
                {pick('사용자 정의 교합기 프레임 (선택 사항)', 'Custom Articulator Frame (Optional)')}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-400 truncate mt-0.5">
                {customArticulatorName
                  ? pick(`적용됨: ${customArticulatorName}`, `Loaded: ${customArticulatorName}`)
                  : pick(
                      '기본 제공 4종 교합기 프리셋 외 별도 STL 추가 가능',
                      'Import a custom STL in addition to the 4 built-in presets'
                    )}
              </div>
            </div>
            <input
              ref={articInputRef}
              type="file"
              accept=".stl"
              className="hidden"
              onChange={(e) => {
                void handleFile('artic', e.target.files?.[0], onImportArticulatorStl);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => articInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              {busySlot === 'artic'
                ? pick('로딩 중...', 'Loading...')
                : pick('교합기 STL 선택', 'Select Articulator STL')}
            </button>
          </div>
        </div>

        <div className="flex justify-end px-5 py-3 bg-[#10161e] border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            {pick('완료', 'Done')}
          </button>
        </div>
      </div>
    </div>
  );
};

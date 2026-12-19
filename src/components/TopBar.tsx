import React from 'react';
import { Globe, Redo2, Undo2, Upload } from 'lucide-react';
import type { WorkflowStep } from '../types/dental';
import { useLanguage } from '../i18n/LanguageContext';

interface TopBarProps {
  activeStep: WorkflowStep;
  onSelectStep: (step: WorkflowStep) => void;
  onOpenImportModal: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeStep,
  onSelectStep,
  onOpenImportModal,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  const { lang, setLang, pick } = useLanguage();

  const workflowTabs: { id: WorkflowStep; label: string }[] = [
    { id: 'models', label: pick('01. 모델 & 교합기', '01. Models & Articulator') },
    { id: 'landmarks', label: pick('02. 기준점 지정', '02. Landmarks') },
    { id: 'mounting', label: pick('03. 마운팅 & 운동', '03. Mounting & Motion') },
    { id: 'occlusion', label: pick('04. 교합 간섭 분석', '04. Occlusion Analysis') },
  ];

  return (
    <header className="h-14 w-full px-6 flex items-center justify-between gap-6 bg-[#0e1319] border-b border-slate-800/90 shrink-0 z-20">
      {/* Zone 1: Single-line Brand Wordmark */}
      <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
        ArticLab 3D
      </span>

      {/* Zone 2: 4 Concise Single-Line Workflow Navigation Links */}
      <nav
        aria-label={pick('워크플로우 단계', 'Workflow steps')}
        className="flex items-center gap-6 overflow-x-auto no-scrollbar"
      >
        {workflowTabs.map((tab) => {
          const isActive = activeStep === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectStep(tab.id)}
              className={`relative h-14 px-1 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                isActive ? 'text-sky-400' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-sky-400" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Undo / Redo + Language Selector (Korean / English) + Primary Import STL Action */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div
          role="group"
          aria-label={pick('실행 취소 및 다시 실행', 'Undo and Redo')}
          className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#0b1016] border border-slate-800 shrink-0"
        >
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label={pick('실행 취소 (Ctrl+Z)', 'Undo (Ctrl+Z)')}
            title={pick('실행 취소 (Ctrl+Z)', 'Undo (Ctrl+Z)')}
            className={`inline-flex items-center justify-center w-7 h-7 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              canUndo
                ? 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/80 cursor-pointer'
                : 'text-slate-600 cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label={pick('다시 실행 (Ctrl+Y)', 'Redo (Ctrl+Y)')}
            title={pick('다시 실행 (Ctrl+Y)', 'Redo (Ctrl+Y)')}
            className={`inline-flex items-center justify-center w-7 h-7 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              canRedo
                ? 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/80 cursor-pointer'
                : 'text-slate-600 cursor-not-allowed'
            }`}
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div
          role="group"
          aria-label={pick('앱 언어 선택', 'App language selection')}
          title={pick('앱 언어 선택 (한글 / English)', 'Select app language (Korean / English)')}
          className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#0b1016] border border-slate-800 shrink-0"
        >
          <Globe className="w-3.5 h-3.5 text-slate-400 mx-1.5 shrink-0" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setLang('ko')}
            aria-pressed={lang === 'ko'}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              lang === 'ko'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/45 font-semibold'
                : 'text-slate-400 border border-transparent hover:text-slate-100 hover:bg-slate-800/80'
            }`}
          >
            한글
          </button>
          <button
            type="button"
            onClick={() => setLang('en')}
            aria-pressed={lang === 'en'}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              lang === 'en'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/45 font-semibold'
                : 'text-slate-400 border border-transparent hover:text-slate-100 hover:bg-slate-800/80'
            }`}
          >
            EN
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenImportModal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-sky-500 hover:bg-sky-400 text-[#071018] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          {pick('STL 불러오기', 'Import STL')}
        </button>
      </div>
    </header>
  );
};

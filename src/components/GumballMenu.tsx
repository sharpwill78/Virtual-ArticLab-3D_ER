import React, { useState } from 'react';
import {
  Check,
  Link2,
  Lock,
  Move,
  MoveHorizontal,
  MoveVertical,
  Rotate3d,
  RotateCcw,
  Unlink2,
} from 'lucide-react';
import {
  extraKeyToGumballTarget,
  gumballTargetToExtraKey,
  type ArchTransformOffset,
  type ExtraScanKey,
  type GumballMode,
  type GumballState,
  type GumballTarget,
} from '../types/dental';
import { useLanguage } from '../i18n/LanguageContext';

export interface GumballExtraScanItem {
  key: ExtraScanKey;
  shortLabel: string;
  linked: boolean;
  hasTransform: boolean;
}

interface GumballMenuProps {
  gumball: GumballState;
  loadedExtraScans: GumballExtraScanItem[];
  extraLinked: boolean;
  onToggleExtraLinked: () => void;
  onChangeMode: (mode: GumballMode) => void;
  onChangeTarget: (target: GumballTarget) => void;
  onUpdateOffset: (
    axis: 'x' | 'y' | 'z',
    kind: 'pos' | 'rotDeg',
    value: number
  ) => void;
  onResetGumball: () => void;
  onLockBonwillOffset: () => Promise<'server' | 'local'>;
}

export const GumballMenu: React.FC<GumballMenuProps> = ({
  gumball,
  loadedExtraScans,
  extraLinked,
  onToggleExtraLinked,
  onChangeMode,
  onChangeTarget,
  onUpdateOffset,
  onResetGumball,
  onLockBonwillOffset,
}) => {
  const { pick } = useLanguage();
  const [locking, setLocking] = useState(false);
  const [lockedFlash, setLockedFlash] = useState(false);

  const modeButtons: {
    id: GumballMode;
    label: string;
    title: string;
    Icon?: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'off', label: pick('끄기', 'Off'), title: pick('Gumball 숨기기 (Esc)', 'Hide Gumball (Esc)') },
    {
      id: 'horizontal',
      label: pick('수평', 'Horiz'),
      title: pick('XZ 수평 평면 이동 (단축키: G)', 'XZ Horizontal Plane Move (Key: G)'),
      Icon: MoveHorizontal,
    },
    {
      id: 'vertical',
      label: pick('수직', 'Vert'),
      title: pick('Y 수직 축 이동 (단축키: V)', 'Y Vertical Axis Move (Key: V)'),
      Icon: MoveVertical,
    },
    {
      id: 'translate',
      label: pick('3D 이동', '3D Move'),
      title: pick('XYZ 전체 이동 (단축키: T)', 'XYZ Free Translate (Key: T)'),
      Icon: Move,
    },
    {
      id: 'rotate',
      label: pick('회전', 'Rotate'),
      title: pick('3축 회전 (단축키: R)', '3-Axis Rotate (Key: R)'),
      Icon: Rotate3d,
    },
  ];

  const targetButtons: { id: GumballTarget; label: string }[] = [
    { id: 'both', label: pick('상·하악 동시', 'Both Arches') },
    { id: 'upper', label: pick('상악', 'Upper') },
    { id: 'lower', label: pick('하악', 'Lower') },
  ];

  const activeExtraKey = gumballTargetToExtraKey(gumball.target);
  const activeExtraItem = activeExtraKey
    ? loadedExtraScans.find((s) => s.key === activeExtraKey) ?? null
    : null;
  const isTargetingExtra = activeExtraKey !== null && activeExtraItem !== null;

  const activeOffset: ArchTransformOffset = isTargetingExtra
    ? gumball.extra[activeExtraKey]
    : gumball.target === 'lower'
      ? gumball.lower
      : gumball.upper;

  const linkedExtraCount = loadedExtraScans.filter((s) => s.linked).length;
  const willMoveExtraBundle = Boolean(
    isTargetingExtra && extraLinked && activeExtraItem?.linked && linkedExtraCount > 1
  );

  const hasVerticalShift = !isTargetingExtra && Math.abs(activeOffset.pos.y) > 0.01;

  const handleLockClick = async () => {
    setLocking(true);
    try {
      await onLockBonwillOffset();
      setLockedFlash(true);
      window.setTimeout(() => setLockedFlash(false), 1800);
    } finally {
      setLocking(false);
    }
  };

  const hasArchTransform =
    Math.abs(gumball.upper.pos.x) > 0.01 ||
    Math.abs(gumball.upper.pos.y) > 0.01 ||
    Math.abs(gumball.upper.pos.z) > 0.01 ||
    Math.abs(gumball.upper.rotDeg.x) > 0.05 ||
    Math.abs(gumball.upper.rotDeg.y) > 0.05 ||
    Math.abs(gumball.upper.rotDeg.z) > 0.05 ||
    Math.abs(gumball.lower.pos.x) > 0.01 ||
    Math.abs(gumball.lower.pos.y) > 0.01 ||
    Math.abs(gumball.lower.pos.z) > 0.01 ||
    Math.abs(gumball.lower.rotDeg.x) > 0.05 ||
    Math.abs(gumball.lower.rotDeg.y) > 0.05 ||
    Math.abs(gumball.lower.rotDeg.z) > 0.05;

  const hasExtraTransform = isTargetingExtra
    ? willMoveExtraBundle
      ? loadedExtraScans.some((s) => s.linked && s.hasTransform)
      : Boolean(activeExtraItem?.hasTransform)
    : false;

  const hasAnyTransform = isTargetingExtra ? hasExtraTransform : hasArchTransform;

  const showXInput = gumball.mode === 'horizontal' || gumball.mode === 'translate';
  const showYInput = gumball.mode === 'vertical' || gumball.mode === 'translate';
  const showZInput = gumball.mode === 'horizontal' || gumball.mode === 'translate';
  const isRotate = gumball.mode === 'rotate';

  return (
    <div className="pointer-events-auto flex flex-col gap-1.5 w-fit">
      {/* Primary Gumball Control Bar */}
      <div className="flex flex-wrap items-center gap-2 px-2 py-1 rounded-md bg-[#121821]/94 border border-slate-800">
        <span className="text-[11px] font-semibold text-slate-300 pl-1 whitespace-nowrap">
          Gumball
        </span>

        {/* Mode Selector */}
        <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#0b1016] border border-slate-800/90">
          {modeButtons.map(({ id, label, title, Icon }) => {
            const active = gumball.mode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeMode(id)}
                title={title}
                aria-pressed={active}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? id === 'off'
                      ? 'bg-slate-700 text-white'
                      : 'bg-sky-500 text-[#071018] font-semibold'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/80'
                }`}
              >
                {Icon && <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />}
                {label}
              </button>
            );
          })}
        </div>

        {/* Target Arch Selector (Upper / Lower / Both) */}
        <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#0b1016] border border-slate-800/90">
          {targetButtons.map((t) => {
            const active = gumball.target === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTarget(t.id)}
                aria-pressed={active}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-700 text-sky-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {(hasVerticalShift || lockedFlash) && (
          <button
            type="button"
            disabled={locking}
            onClick={() => void handleLockClick()}
            title={pick(
              '현재 Bonwill 가이드 위치를 선택된 교합기에 영구 고정',
              'Permanently lock current Bonwill guide position to the selected articulator'
            )}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lockedFlash
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-sky-500/18 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40'
            }`}
          >
            {lockedFlash ? (
              <Check className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Lock className="w-3 h-3" aria-hidden="true" />
            )}
            {locking
              ? pick('고정 중...', 'Locking...')
              : lockedFlash
                ? pick('Bonwill 고정됨', 'Bonwill Locked')
                : pick('Bonwill 좌표 고정', 'Lock Bonwill')}
          </button>
        )}

        {hasAnyTransform && (
          <button
            type="button"
            onClick={onResetGumball}
            title={
              isTargetingExtra
                ? willMoveExtraBundle
                  ? pick(
                      '연동된 추가 스캔 Gumball 이동/회전 초기화',
                      'Reset Gumball transform for linked extra scans'
                    )
                  : pick(
                      '선택된 추가 스캔 Gumball 이동/회전 초기화',
                      'Reset Gumball transform for selected extra scan'
                    )
                : pick('상·하악 수동 이동/회전 초기화', 'Reset manual upper/lower arch transform')
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            {pick('초기화', 'Reset')}
          </button>
        )}
      </div>

      {/* Extra Scan Gumball Target & Chain/Link Row (shown whenever Extra Scan STLs are loaded) */}
      {loadedExtraScans.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-2 py-1 rounded-md bg-[#121821]/94 border border-slate-800">
          <span className="text-[11px] font-semibold text-cyan-300 pl-1 whitespace-nowrap">
            {pick('추가 스캔', 'Extra Scan')}
          </span>

          <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded bg-[#0b1016] border border-slate-800/90">
            {loadedExtraScans.map((scan) => {
              const targetId = extraKeyToGumballTarget(scan.key);
              const active = gumball.target === targetId;
              return (
                <button
                  key={scan.key}
                  type="button"
                  onClick={() => {
                    onChangeTarget(targetId);
                    if (gumball.mode === 'off') {
                      onChangeMode('translate');
                    }
                  }}
                  aria-pressed={active}
                  title={pick(
                    `${scan.shortLabel}을(를) Gumball로 수직·수평·회전 이동`,
                    `Move/rotate ${scan.shortLabel} with Gumball`
                  )}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/55 font-semibold'
                      : 'text-slate-400 border border-transparent hover:text-slate-100 hover:bg-slate-800/70'
                  }`}
                >
                  {scan.linked && (
                    <Link2 className="w-2.5 h-2.5 text-cyan-400 shrink-0" aria-hidden="true" />
                  )}
                  {scan.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Global Chain/Link Toggle for Extra Scan Movement */}
          <button
            type="button"
            onClick={onToggleExtraLinked}
            aria-pressed={extraLinked}
            title={
              extraLinked
                ? pick(
                    '사슬 연동 ON: 링크된 추가 스캔들이 한꺼번에 묶여서 이동·회전 (클릭하여 개별 이동으로 전환)',
                    'Link ON: Move/rotate all linked extra scans together (click for individual mode)'
                  )
                : pick(
                    '사슬 연동 OFF: 선택한 추가 스캔 1개만 개별 이동·회전 (클릭하여 묶음 연동으로 전환)',
                    'Link OFF: Move/rotate selected extra scan individually (click for linked group mode)'
                  )
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              extraLinked
                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/30'
                : 'bg-slate-800/90 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            {extraLinked ? (
              <>
                <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                {pick(
                  `연동 ON${linkedExtraCount > 1 ? ` (${linkedExtraCount}개)` : ''}`,
                  `Link ON${linkedExtraCount > 1 ? ` (${linkedExtraCount})` : ''}`
                )}
              </>
            ) : (
              <>
                <Unlink2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                {pick('개별 OFF', 'Single OFF')}
              </>
            )}
          </button>
        </div>
      )}

      {/* Live Numeric Precision Strip (shown when Gumball is active) */}
      {gumball.mode !== 'off' && (
        <div className="flex flex-wrap items-center gap-3 px-2.5 py-1.5 rounded-md bg-[#121821]/94 border border-slate-800 text-[11px]">
          {isTargetingExtra && activeExtraItem && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-cyan-300 pr-2 border-r border-slate-800 whitespace-nowrap">
              {willMoveExtraBundle ? (
                <>
                  <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  {pick(`묶음 이동 (${linkedExtraCount}개)`, `Linked Move (${linkedExtraCount})`)}
                </>
              ) : (
                <>
                  <Unlink2 className="w-3 h-3 shrink-0 text-slate-400" aria-hidden="true" />
                  {pick(`${activeExtraItem.shortLabel} 개별 이동`, `${activeExtraItem.shortLabel} Single Move`)}
                </>
              )}
            </span>
          )}

          {(showXInput || showYInput || showZInput) && (
            <>
              {showXInput && (
                <label className="inline-flex items-center gap-1.5">
                  <span className="font-mono-tabular font-semibold text-red-400">X</span>
                  <input
                    type="number"
                    step={0.5}
                    value={Number(activeOffset.pos.x.toFixed(1))}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v)) onUpdateOffset('x', 'pos', v);
                    }}
                    className="w-16 px-1.5 py-0.5 rounded bg-[#0b1016] border border-slate-700 font-mono-tabular text-slate-100 text-right focus:outline-none focus:border-sky-400"
                  />
                  <span className="text-slate-500">mm</span>
                </label>
              )}

              {showYInput && (
                <label className="inline-flex items-center gap-1.5">
                  <span className="font-mono-tabular font-semibold text-emerald-400">Y</span>
                  <input
                    type="number"
                    step={0.5}
                    value={Number(activeOffset.pos.y.toFixed(1))}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v)) onUpdateOffset('y', 'pos', v);
                    }}
                    className="w-16 px-1.5 py-0.5 rounded bg-[#0b1016] border border-slate-700 font-mono-tabular text-slate-100 text-right focus:outline-none focus:border-sky-400"
                  />
                  <span className="text-slate-500">mm</span>
                </label>
              )}

              {showZInput && (
                <label className="inline-flex items-center gap-1.5">
                  <span className="font-mono-tabular font-semibold text-sky-400">Z</span>
                  <input
                    type="number"
                    step={0.5}
                    value={Number(activeOffset.pos.z.toFixed(1))}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v)) onUpdateOffset('z', 'pos', v);
                    }}
                    className="w-16 px-1.5 py-0.5 rounded bg-[#0b1016] border border-slate-700 font-mono-tabular text-slate-100 text-right focus:outline-none focus:border-sky-400"
                  />
                  <span className="text-slate-500">mm</span>
                </label>
              )}
            </>
          )}

          {isRotate && (
            <>
              <label className="inline-flex items-center gap-1.5">
                <span className="font-mono-tabular font-semibold text-red-400">RX</span>
                <input
                  type="number"
                  step={1}
                  value={Number(activeOffset.rotDeg.x.toFixed(1))}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v)) onUpdateOffset('x', 'rotDeg', v);
                  }}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#0b1016] border border-slate-700 font-mono-tabular text-slate-100 text-right focus:outline-none focus:border-sky-400"
                />
                <span className="text-slate-500">°</span>
              </label>

              <label className="inline-flex items-center gap-1.5">
                <span className="font-mono-tabular font-semibold text-emerald-400">RY</span>
                <input
                  type="number"
                  step={1}
                  value={Number(activeOffset.rotDeg.y.toFixed(1))}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v)) onUpdateOffset('y', 'rotDeg', v);
                  }}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#0b1016] border border-slate-700 font-mono-tabular text-slate-100 text-right focus:outline-none focus:border-sky-400"
                />
                <span className="text-slate-500">°</span>
              </label>

              <label className="inline-flex items-center gap-1.5">
                <span className="font-mono-tabular font-semibold text-sky-400">RZ</span>
                <input
                  type="number"
                  step={1}
                  value={Number(activeOffset.rotDeg.z.toFixed(1))}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v)) onUpdateOffset('z', 'rotDeg', v);
                  }}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#0b1016] border border-slate-700 font-mono-tabular text-slate-100 text-right focus:outline-none focus:border-sky-400"
                />
                <span className="text-slate-500">°</span>
              </label>
            </>
          )}
        </div>
      )}
    </div>
  );
};

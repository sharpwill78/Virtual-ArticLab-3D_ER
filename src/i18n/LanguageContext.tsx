import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getLandmarkMeta,
  type AlignArch,
  type ExtraScanKey,
  type LandmarkKey,
} from '../types/dental';

export type AppLanguage = 'ko' | 'en';

const STORAGE_KEY = 'articlab3d_language';

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  isEn: boolean;
  pick: (ko: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'ko',
  setLang: () => undefined,
  isEn: false,
  pick: (ko) => ko,
});

function readInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'ko';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ko') return saved;
  } catch {
    // Ignore storage access errors in restricted iframe environments
  }
  return 'ko';
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(readInitialLanguage);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const pick = useCallback((ko: string, en: string) => (lang === 'en' ? en : ko), [lang]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang,
      isEn: lang === 'en',
      pick,
    }),
    [lang, setLang, pick]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

const EN_UPPER_LANDMARK_META: Record<
  LandmarkKey,
  { label: string; shortLabel: string; instruction: string }
> = {
  molar16: {
    label: 'Upper Right 1st Molar (#16)',
    shortLabel: 'Right Molar (#16)',
    instruction: 'Click the mesiobuccal cusp tip of upper right 1st molar (#16)',
  },
  molar26: {
    label: 'Upper Left 1st Molar (#26)',
    shortLabel: 'Left Molar (#26)',
    instruction: 'Click the mesiobuccal cusp tip of upper left 1st molar (#26)',
  },
  incisor11: {
    label: 'Upper Right Central Incisor (#11)',
    shortLabel: 'Right Incisor (#11)',
    instruction: 'Click the incisal edge center of upper right central incisor (#11)',
  },
  incisor21: {
    label: 'Upper Left Central Incisor (#21)',
    shortLabel: 'Left Incisor (#21)',
    instruction: 'Click the incisal edge center of upper left central incisor (#21)',
  },
};

const EN_LOWER_LANDMARK_META: Record<
  LandmarkKey,
  { label: string; shortLabel: string; instruction: string }
> = {
  molar16: {
    label: 'Lower Right 1st Molar (#46)',
    shortLabel: 'Right Molar (#46)',
    instruction: 'Click the mesiobuccal cusp tip of lower right 1st molar (#46)',
  },
  molar26: {
    label: 'Lower Left 1st Molar (#36)',
    shortLabel: 'Left Molar (#36)',
    instruction: 'Click the mesiobuccal cusp tip of lower left 1st molar (#36)',
  },
  incisor11: {
    label: 'Lower Right Central Incisor (#41)',
    shortLabel: 'Right Incisor (#41)',
    instruction: 'Click the incisal edge center of lower right central incisor (#41)',
  },
  incisor21: {
    label: 'Lower Left Central Incisor (#31)',
    shortLabel: 'Left Incisor (#31)',
    instruction: 'Click the incisal edge center of lower left central incisor (#31)',
  },
};

export function getLocalizedLandmarkMeta(
  key: LandmarkKey,
  arch: AlignArch,
  lang: AppLanguage
) {
  const base = getLandmarkMeta(key, arch);
  if (lang === 'ko') return base;
  const en = arch === 'lower' ? EN_LOWER_LANDMARK_META[key] : EN_UPPER_LANDMARK_META[key];
  return { ...base, ...en };
}

const ANATOMICAL_ZONE_EN: Record<string, string> = {
  '전치부 절단연': 'Anterior Incisal',
  '우측 견치부': 'Right Canine',
  '좌측 견치부': 'Left Canine',
  '우측 소구치부': 'Right Premolar',
  '좌측 소구치부': 'Left Premolar',
  '우측 제1대구치부': 'Right 1st Molar',
  '좌측 제1대구치부': 'Left 1st Molar',
  '우측 제2대구치부': 'Right 2nd Molar',
  '좌측 제2대구치부': 'Left 2nd Molar',
};

export function translateAnatomicalZone(zone: string, lang: AppLanguage): string {
  if (lang === 'ko') return zone;
  return ANATOMICAL_ZONE_EN[zone] ?? zone;
}

export function translateExcursionTag(tag: string | undefined, lang: AppLanguage): string {
  if (!tag) return '';
  if (lang === 'ko') return tag;
  if (tag === '좌측방') return 'Left Lat.';
  if (tag === '우측방') return 'Right Lat.';
  if (tag === '전방') return 'Protrusion';
  if (tag === '개구') return 'Opening';
  if (tag.startsWith('전방 ')) return `Prot. ${tag.slice(3)}`;
  return tag;
}

export function getExtraScanLabel(
  key: ExtraScanKey,
  lang: AppLanguage,
  variant: 'full' | 'short' = 'full'
): string {
  if (lang === 'en') {
    if (variant === 'short') {
      switch (key) {
        case 'facial':
          return 'Facial';
        case 'ct':
          return 'CT';
        case 'extraUpper':
          return 'Extra Upper';
        case 'extraLower':
          return 'Extra Lower';
      }
    }
    switch (key) {
      case 'facial':
        return 'Facial Scan';
      case 'ct':
        return 'CT STL';
      case 'extraUpper':
        return 'Extra Upper STL';
      case 'extraLower':
        return 'Extra Lower STL';
    }
  }
  if (variant === 'short') {
    switch (key) {
      case 'facial':
        return '안면스캔';
      case 'ct':
        return 'CT';
      case 'extraUpper':
        return '추가 상악';
      case 'extraLower':
        return '추가 하악';
    }
  }
  switch (key) {
    case 'facial':
      return '안면스캔 (Facial)';
    case 'ct':
      return 'CT STL';
    case 'extraUpper':
      return '추가 상악 STL';
    case 'extraLower':
      return '추가 하악 STL';
  }
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { I18nManager } from 'react-native';

export type Language = 'en' | 'ar';
type LanguageContextValue = { language: Language; isRtl: boolean; setLanguage: (language: Language) => void; toggleLanguage: () => void; t: (english: string, arabic: string) => string };
const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>('en');
  useEffect(() => { const timer = setTimeout(() => { void AsyncStorage.getItem('attendance-language').then((saved) => { if (saved === 'ar' || saved === 'en') setLanguageState(saved); }); }, 0); return () => clearTimeout(timer); }, []);
  const setLanguage = (next: Language) => { I18nManager.allowRTL(true); I18nManager.forceRTL(next === 'ar'); setLanguageState(next); void AsyncStorage.setItem('attendance-language', next); };
  const value = useMemo(() => ({ language, isRtl: language === 'ar', setLanguage, toggleLanguage: () => setLanguage(language === 'en' ? 'ar' : 'en'), t: (english: string, arabic: string) => language === 'ar' ? arabic : english }), [language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() { const value = useContext(LanguageContext); if (!value) throw new Error('useLanguage must be used inside LanguageProvider'); return value; }

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import type { ApiLanguage } from "../api/client";
import { copyFor, type Copy } from "../i18n";

interface LanguageValue {
  lang: ApiLanguage;
  isEn: boolean;
  copy: Copy;
}

const LanguageContext = createContext<LanguageValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const lang: ApiLanguage = "en-US";
  useEffect(() => {
    document.documentElement.lang = "en";
  }, []);

  const value = useMemo<LanguageValue>(
    () => ({
      lang,
      isEn: true,
      copy: copyFor(lang),
    }),
    [lang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used inside LanguageProvider");
  return ctx;
}

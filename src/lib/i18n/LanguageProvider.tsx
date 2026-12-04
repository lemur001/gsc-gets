"use client";

// English-only UI strings. `t(key)` looks a key up in src/locales/en.json and falls back to the
// key itself. `language` is always "en"; it stays in the context so date/number formatting code
// that reads it keeps working.
import React, { createContext, useContext, ReactNode } from "react";
import en from "@/locales/en.json";

type Language = "en";
type Dictionary = typeof en;

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: keyof Dictionary) => string;
}

const t = (key: keyof Dictionary): string => en[key] || key;
const value: LanguageContextType = { language: "en", setLanguage: () => {}, t };
const LanguageContext = createContext<LanguageContextType>(value);

export const LanguageProvider = ({ children }: { children: ReactNode }) => (
  <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
);

export const useLanguage = () => useContext(LanguageContext);

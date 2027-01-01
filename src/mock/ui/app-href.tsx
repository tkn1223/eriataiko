'use client';

import { createContext, useContext, type ReactNode } from 'react';

/**
 * アプリの中のリンクの頭に付ける文字。本物の画面は空、試し用の画面は `/mock`。
 * 画面の部品はこれを通してリンクを作るので、同じ部品が mock/ の中に留まる。
 */
const HrefPrefixContext = createContext('');

export function AppHrefProvider({ prefix, children }: { prefix: string; children: ReactNode }) {
  return <HrefPrefixContext.Provider value={prefix}>{children}</HrefPrefixContext.Provider>;
}

export function useHrefPrefix(): string {
  return useContext(HrefPrefixContext);
}

/** `appHref('/matches')` で、いまの画面に合った行き先にする。 */
export function useAppHref(): (path: string) => string {
  const prefix = useHrefPrefix();
  return (path) => `${prefix}${path}`;
}

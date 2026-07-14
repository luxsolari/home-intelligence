import { APP_VERSION } from "./changelog";

export const FAVICON_URLS = {
  light: `/icon-light-32x32.png?v=${APP_VERSION}`,
  dark: `/icon-dark-32x32.png?v=${APP_VERSION}`,
  svg: `/icon.svg?v=${APP_VERSION}`,
  apple: `/apple-icon.png?v=${APP_VERSION}`,
} as const;

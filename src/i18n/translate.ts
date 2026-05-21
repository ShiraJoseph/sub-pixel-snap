import en from './messages/en.json';

/**
 * Translation key; strongly typed against the en.json keyset so
 * every translate() call is validated at compile time.
 */
export type MessageKey = keyof typeof en;

type TranslateParams = Record<string, string | number>;

/**
 * Look up the user-facing string for the given key. Optional params
 * substitute `{name}` placeholders in the message. Additional locales
 * drop in under messages/ with the same keyset.
 */
export const translate = (key: MessageKey, params?: TranslateParams): string => {
  const message: string = en[key];

  if (!params) return message;

  return Object.entries(params).reduce(
    (current, [name, value]) => current.replace(`{${name}}`, String(value)),
    message,
  );
};

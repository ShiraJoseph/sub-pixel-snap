import en from './messages/en.json';

/** Translation key — strongly typed against the en.json keyset so
 *  every translate() call is validated at compile time. */
export type MessageKey = keyof typeof en;

/** Look up the user-facing string for the given key in the active
 *  locale. Today's only locale is English; additional locales drop
 *  in under messages/ with the same keyset. */
export const translate = (key: MessageKey): string => en[key];

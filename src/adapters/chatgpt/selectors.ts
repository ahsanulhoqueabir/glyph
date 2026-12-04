/**
 * ChatGPT DOM contract. All ChatGPT selectors live here so a site change
 * is a one-file fix. Two layouts are supported:
 *  - current (checked on chatgpt.com, Dec 2026): assistant text carries
 *    data-chatgpt-selection-message-id; user messages are search units whose
 *    key ends in ":user".
 *  - legacy: data-message-author-role + data-message-id on one node.
 */
export const CHATGPT_HOSTS = ['chatgpt.com', 'chat.openai.com'] as const;

const LEGACY_MESSAGE = '[data-message-author-role][data-message-id]';
const ASSISTANT_MESSAGE = '[data-chatgpt-selection-message-id]';
const USER_MESSAGE = '[data-chatgpt-search-unit-key$=":user"]';

export const SEL = {
  message: `${LEGACY_MESSAGE}, ${ASSISTANT_MESSAGE}, ${USER_MESSAGE}`,
  legacyMessage: LEGACY_MESSAGE,
  assistantMessage: ASSISTANT_MESSAGE,
  userMessage: USER_MESSAGE,
  /** Rendered markdown of assistant messages (legacy layout). */
  assistantContent: '.markdown',
  /** Plain text of user messages (legacy layout). */
  userContent: '.whitespace-pre-wrap',
  /** Rendered text inside a current-layout assistant message. */
  assistantText: '[data-selected-text-overlay-target]',
  /** Text inside a current-layout user bubble (excludes edit/copy controls). */
  userText: '[data-user-message-bubble] .whitespace-pre-wrap',
  main: 'main',
  /** Not part of the message text: duplicated MathML and copy/find chrome. */
  excluded: '.katex-mathml, [data-markdown-copy="exclude"], [data-thread-find-skip]',
} as const;

/** /c/<id>, /g/<gizmo-or-project>/c/<id>; ids are UUID-like. */
export const CONVERSATION_PATH = /^\/(?:g\/([^/]+)\/)?c\/([0-9a-zA-Z][0-9a-zA-Z-]{7,})(?:\/|$)/;
/** Project slugs look like g-p-<hex>-<slug>; custom GPTs are g-<id>-<slug>. */
export const PROJECT_SEGMENT = /^(g-p-[0-9a-zA-Z]+)(?:-.*)?$/;

export const GENERIC_TITLES = new Set(['chatgpt', 'new chat', 'openai', '']);

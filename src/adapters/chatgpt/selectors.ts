/**
 * ChatGPT DOM contract. All ChatGPT selectors live here so a site change
 * is a one-file fix. Verified against chatgpt.com markup (Dec 2026): each
 * message node carries data-message-author-role and data-message-id.
 */
export const CHATGPT_HOSTS = ['chatgpt.com', 'chat.openai.com'] as const;

export const SEL = {
  message: '[data-message-author-role][data-message-id]',
  /** Rendered markdown of assistant messages. */
  assistantContent: '.markdown',
  /** Plain text of user messages. */
  userContent: '.whitespace-pre-wrap',
  turn: 'article[data-testid^="conversation-turn"], [data-testid^="conversation-turn"]',
  main: 'main',
  /** KaTeX duplicates math as invisible MathML; exclude it from anchor text. */
  hiddenMath: '.katex-mathml',
} as const;

/** /c/<id>, /g/<gizmo-or-project>/c/<id>; ids are UUID-like. */
export const CONVERSATION_PATH = /^\/(?:g\/([^/]+)\/)?c\/([0-9a-zA-Z][0-9a-zA-Z-]{7,})(?:\/|$)/;
/** Project slugs look like g-p-<hex>-<slug>; custom GPTs are g-<id>-<slug>. */
export const PROJECT_SEGMENT = /^(g-p-[0-9a-zA-Z]+)(?:-.*)?$/;

export const GENERIC_TITLES = new Set(['chatgpt', 'new chat', 'openai', '']);

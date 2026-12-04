import { cx, Icon } from './components';

export function Toast({ message }: { message: { text: string; tone: 'info' | 'error' } | null }) {
  if (!message) return null;
  return (
    <div role="status" className={cx('fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 px-3 h-9 rounded-lg border bg-surface shadow-soft text-[12.5px]',
      message.tone === 'error' ? 'border-[color-mix(in_srgb,var(--g-danger)_35%,transparent)] text-danger' : 'border-line text-fg')}>
      <Icon name={message.tone === 'error' ? 'alert' : 'check'} size={14} />
      {message.text}
    </div>
  );
}

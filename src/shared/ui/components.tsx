import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { COLOR_LABELS } from '../constants';
import type { HighlightColor, PlatformId } from '../types/models';
import { HIGHLIGHT_COLORS } from '../types/models';
import { ICONS, type IconName } from './icon-paths';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }} /* static trusted icon paths only */ />
  );
}

/** Brand mark is loaded from /brand so it can be replaced without code changes. */
export function Logo({ size = 20, wordmark = true }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <img src="/brand/glyph-mark.png" width={size} height={size} alt="GLYPH" className="shrink-0" />
      {wordmark && <span className="wordmark text-fg">GLYPH</span>}
    </span>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; icon?: IconName };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, className, children, ...rest }, ref,
) {
  return (
    <button ref={ref} type="button" {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap',
        size === 'sm' ? 'h-7 px-2.5 text-[12.5px]' : 'h-8.5 px-3.5 text-[13px]',
        variant === 'primary' && 'bg-ink text-ink-fg hover:opacity-90',
        variant === 'secondary' && 'border border-line bg-surface text-fg hover:bg-hover',
        variant === 'ghost' && 'text-muted hover:text-fg hover:bg-hover',
        variant === 'danger' && 'border border-line bg-surface text-danger hover:bg-hover',
        className,
      )}>
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 15} />}
      {children}
    </button>
  );
});

export function IconButton({ icon, label, className, active, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest}
      className={cx('inline-grid place-items-center size-7 rounded-md text-muted hover:text-fg hover:bg-hover transition-colors disabled:opacity-40', active && 'text-accent', className)}>
      <Icon name={icon} size={15} />
    </button>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} {...rest} className={cx('h-8.5 w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-fg placeholder:text-faint outline-none focus:border-line-strong focus:ring-3 focus:ring-[var(--g-ring)]', className)} />;
});

export function SearchInput({ value, onChange, placeholder = 'Search', autoFocus, className }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; className?: string }) {
  return (
    <div className={cx('relative', className)}>
      <Icon name="search" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
      <Input value={value} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-8" aria-label={placeholder} />
      {value && <button type="button" aria-label="Clear search" onClick={() => onChange('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 size-6 grid place-items-center rounded text-faint hover:text-fg"><Icon name="x" size={13} /></button>}
    </div>
  );
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} {...rest} className={cx('w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px] text-fg placeholder:text-faint outline-none focus:border-line-strong focus:ring-3 focus:ring-[var(--g-ring)] resize-y min-h-[72px]', className)} />;
});

export function ColorDot({ color, size = 10 }: { color: HighlightColor; size?: number }) {
  return <span className={`inline-block rounded-full bg-hl-${color} shrink-0`} style={{ width: size, height: size }} title={COLOR_LABELS[color]} />;
}

export function ColorPicker({ value, onChange }: { value?: HighlightColor; onChange: (c: HighlightColor) => void }) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Highlight color">
      {HIGHLIGHT_COLORS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={COLOR_LABELS[c]} title={COLOR_LABELS[c]} onClick={() => onChange(c)}
          className={cx('size-6 grid place-items-center rounded-md hover:bg-hover', value === c && 'bg-hover')}>
          <span className={cx(`size-3 rounded-full bg-hl-${c}`, value === c && 'ring-2 ring-offset-2 ring-offset-surface ring-line-strong')} />
        </button>
      ))}
    </div>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'accent' | 'ok'; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 h-5 px-1.5 rounded-md text-[11px] font-medium border',
      tone === 'neutral' && 'border-line text-muted bg-surface-2',
      tone === 'warn' && 'border-[color-mix(in_srgb,var(--g-danger)_30%,transparent)] text-danger bg-[color-mix(in_srgb,var(--g-danger)_8%,transparent)]',
      tone === 'accent' && 'border-[color-mix(in_srgb,var(--g-accent)_30%,transparent)] text-accent bg-[color-mix(in_srgb,var(--g-accent)_8%,transparent)]',
      tone === 'ok' && 'border-[color-mix(in_srgb,var(--g-success)_30%,transparent)] text-success bg-[color-mix(in_srgb,var(--g-success)_8%,transparent)]',
      className)}>{children}</span>
  );
}

const PLATFORM_NAMES: Record<PlatformId, string> = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini', generic: 'Web' };
export function platformName(p: PlatformId): string { return PLATFORM_NAMES[p] ?? p; }

export function EmptyState({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-12 gap-2">
      <div className="size-10 rounded-xl border border-line bg-surface grid place-items-center text-faint mb-1"><Icon name={icon} size={18} /></div>
      <div className="text-[13.5px] font-medium text-fg">{title}</div>
      {children && <div className="text-[12.5px] text-muted max-w-[300px] leading-relaxed">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-2 border border-line" role="tablist">
      {items.map((it) => (
        <button key={it.value} role="tab" aria-selected={value === it.value} type="button" onClick={() => onChange(it.value)}
          className={cx('flex-1 h-7 px-2.5 rounded-md text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors',
            value === it.value ? 'bg-surface text-fg shadow-soft' : 'text-muted hover:text-fg')}>
          {it.label}
          {it.count !== undefined && <span className={cx('text-[11px] tabular-nums', value === it.value ? 'text-muted' : 'text-faint')}>{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Inline-editable text with explicit save (never silently drops edits). */
export function InlineEditor({ initial, placeholder, onSave, onCancel, rows = 3, saveLabel = 'Save' }: {
  initial: string; placeholder?: string; onSave: (v: string) => Promise<void> | void; onCancel: () => void; rows?: number; saveLabel?: string;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.setSelectionRange(initial.length, initial.length); }, [initial]);
  const save = async () => { setBusy(true); try { await onSave(value); } finally { setBusy(false); } };
  return (
    <div className="flex flex-col gap-2">
      <Textarea ref={ref} rows={rows} value={value} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} maxLength={20000}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save(); }} />
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button size="sm" variant="primary" disabled={busy} onClick={save}>{saveLabel}</Button>
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-6 bg-black/30 backdrop-blur-[1px]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('w-full max-h-[85vh] flex flex-col rounded-2xl border border-line bg-surface shadow-soft', wide ? 'max-w-3xl' : 'max-w-lg')}>
        <div className="flex items-center justify-between px-5 h-13 border-b border-line">
          <div className="text-[14px] font-semibold">{title}</div>
          <IconButton icon="x" label="Close" onClick={onClose} />
        </div>
        <div className="overflow-auto px-5 py-4">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-line flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Spinner() {
  return <span className="inline-block size-4 rounded-full border-2 border-line-strong border-t-transparent animate-spin" aria-label="Loading" />;
}

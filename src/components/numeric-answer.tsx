import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { isNonCanonicalZero, isShortAnswerDraft, parseNumericAnswer, SHORT_ANSWER_LENGTH } from '@/lib/arena-scoring';
import type { TranslationSet } from '@/lib/translations';
import { Button } from './ui/button';
import { Input } from './ui/input';

function blockedInsertion(event: InputEvent) {
  if (!event.inputType?.startsWith('insert')) return false;
  return event.inputType !== 'insertText' || !!event.dataTransfer ||
    (event.data !== null && !/^[-0-9.,]$/.test(event.data));
}

interface NumericAnswerProps {
  lang: string;
  t: TranslationSet;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
}

export function NumericAnswer({ lang, t, value, disabled, onChange, onSubmit }: NumericAnswerProps) {
  const hint = useId();
  const input = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const vi = lang === 'vi';
  const holdStart = useRef<number | null>(null);
  const insertedMinus = useRef(false);
  const valid = parseNumericAnswer(value) !== null;
  const [warnedValue, setWarnedValue] = useState('');
  const zeroError = isNonCanonicalZero(value) && (value.length === SHORT_ANSWER_LENGTH || warnedValue === value);
  useEffect(() => {
    if (!isNonCanonicalZero(value) || value.length === SHORT_ANSWER_LENGTH) return;
    const timer = setTimeout(() => setWarnedValue(value), 500);
    return () => clearTimeout(timer);
  }, [value]);

  // Native beforeinput exposes paste variants and replacement events across keyboards.
  useEffect(() => {
    const field = input.current;
    const guard = (event: InputEvent) => {
      if (!field) return;
      if (blockedInsertion(event)) {
        event.preventDefault();
      } else if (event.inputType === 'insertText' && event.data) {
        const next = field.value.slice(0, field.selectionStart ?? 0) + event.data +
          field.value.slice(field.selectionEnd ?? 0);
        if (!isShortAnswerDraft(next)) event.preventDefault();
      }
    };
    field?.addEventListener('beforeinput', guard);
    return () => field?.removeEventListener('beforeinput', guard);
  }, []);
  const syncSelection = (field: HTMLInputElement) => {
    setSelection({ start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0 });
  };
  return (
    <div className="space-y-4" onKeyDown={event => {
      if (event.key === 'Enter') event.preventDefault();
    }}>
      <p id={hint} className="text-sm font-medium text-muted-foreground">
        {vi
          ? 'Tối đa 4 ô. Dấu trừ chỉ ở ô đầu. Viết đủ số 0 trước dấu thập phân, ví dụ -0,5 hoặc -0.5. Giữ ô đầu khi còn trống để nhập dấu trừ. Bấm nút để nộp.'
          : 'Use up to 4 squares. A minus goes first. Keep the leading zero, as in -0.5 or -0,5. Hold the first square while empty for a minus. Use the button to submit.'}
      </p>
      {/* The four squares mirror one keyboard and screen-reader focus target. */}
      <div className="group relative mx-auto w-full max-w-[19rem]" dir="ltr">
        <div aria-hidden="true" className="grid grid-cols-4 gap-2 sm:gap-3">
          {Array.from({ length: SHORT_ANSWER_LENGTH }, (_, index) => {
            const active = selection.start === selection.end
              ? index === Math.min(selection.start, SHORT_ANSWER_LENGTH - 1)
              : index >= selection.start && index < selection.end;
            return <span key={index} data-slot="answer" data-active={active}
              className={cn('flex aspect-square min-w-0 items-center justify-center rounded-xl border-2 border-input bg-background text-3xl font-bold tabular-nums sm:text-4xl',
                active && 'group-focus-within:border-primary group-focus-within:bg-primary/10 group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:ring-offset-2 group-focus-within:ring-offset-background',
                disabled && 'bg-muted')}>
              {value[index]}
            </span>;
          })}
        </div>
        <Input ref={input} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
          value={value} disabled={disabled} maxLength={SHORT_ANSWER_LENGTH}
          onPaste={event => event.preventDefault()}
          onDrop={event => event.preventDefault()}
          onDragOver={event => event.preventDefault()}
          onContextMenu={event => event.preventDefault()}
          onKeyDown={event => {
            if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') ||
              (event.shiftKey && event.key === 'Insert')) event.preventDefault();
          }}
          onChange={event => {
            const next = event.currentTarget.value;
            if (blockedInsertion(event.nativeEvent as InputEvent) ||
              next.length > value.length + 1 || !isShortAnswerDraft(next)) return;
            setWarnedValue('');
            syncSelection(event.currentTarget);
            onChange(next);
          }}
          onBlur={() => { if (isNonCanonicalZero(value)) setWarnedValue(value); }}
          onFocus={event => syncSelection(event.currentTarget)}
          onSelect={event => syncSelection(event.currentTarget)}
          onPointerDown={event => {
            insertedMinus.current = false;
            const rect = event.currentTarget.getBoundingClientRect();
            holdStart.current = !value && event.pointerType === 'touch' &&
              event.clientX < rect.left + rect.width / SHORT_ANSWER_LENGTH ? event.timeStamp : null;
          }}
          onPointerCancel={() => { holdStart.current = null; }}
          onPointerUp={event => {
            if (holdStart.current !== null && event.timeStamp - holdStart.current >= 500 && !value && !disabled) {
              insertedMinus.current = true;
              event.currentTarget.focus();
              onChange('-');
              setSelection({ start: 1, end: 1 });
            }
            holdStart.current = null;
          }}
          onClick={event => {
            if (!event.detail || event.detail > 1) return;
            const field = event.currentTarget;
            const rect = field.getBoundingClientRect();
            if (!rect.width) return;
            const index = Math.max(0, Math.floor((event.clientX - rect.left) * SHORT_ANSWER_LENGTH / rect.width));
            if (insertedMinus.current) field.setSelectionRange(1, 1);
            else field.setSelectionRange(index, index + 1);
            syncSelection(field);
          }}
          placeholder={t.typeYourAnswer} aria-label={t.shortAnswer} aria-invalid={zeroError}
          aria-describedby={zeroError ? `${hint} ${hint}-zero` : hint}
          className="absolute inset-0 h-full cursor-text opacity-0 [-webkit-touch-callout:none]" />
      </div>
      <div className="min-h-5">
        {zeroError && <p id={`${hint}-zero`} role="status" className="text-center text-sm font-semibold text-rose-800 dark:text-rose-300">
          {vi ? 'Nếu đáp án bằng 0, chỉ nhập 0.' : 'For a zero answer, enter only 0.'}
        </p>}
      </div>
      {!disabled && <Button type="button" disabled={!valid} onClick={() => {
        if (valid && !disabled) onSubmit(value);
      }} className="w-full h-14 md:h-20 rounded-2xl btn-duo bg-primary text-primary-foreground font-black text-base md:text-2xl uppercase tracking-widest">
        {t.submitAnswer}
      </Button>}
    </div>
  );
}

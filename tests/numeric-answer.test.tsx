import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { NumericAnswer } from '@/components/numeric-answer';
import { translations } from '@/lib/translations';

afterEach(cleanup);

function setup(initial = '') {
  const submit = vi.fn();
  function Field() {
    const [value, setValue] = useState(initial);
    return <NumericAnswer lang="vi" t={translations.vi} value={value} disabled={false} onChange={setValue} onSubmit={submit} />;
  }
  const { container } = render(<Field />);
  const input = screen.getByRole('textbox', { name: translations.vi.shortAnswer }) as HTMLInputElement;
  const slots = () => Array.from(container.querySelectorAll('[data-slot="answer"]'));
  const active = () => slots().findIndex(slot => slot.getAttribute('data-active') === 'true');
  return { input, slots, active, submit, user: userEvent.setup() };
}

it('keeps integer entry, caps input at four and requires the button', async () => {
  const { user, input, slots, active, submit } = setup();
  await user.tab();
  expect(document.activeElement).toBe(input);
  expect(input.maxLength).toBe(4);
  expect(input.inputMode).toBe('decimal');
  expect(slots()).toHaveLength(4);
  expect(screen.queryByRole('button', { name: 'Đổi dấu' })).toBeNull();
  const button = screen.getByRole('button', { name: translations.vi.submitAnswer }) as HTMLButtonElement;
  await user.keyboard('a+− -');
  expect(input.value).toBe('-');
  expect(button.disabled).toBe(true);
  await user.keyboard('-1');
  expect(active()).toBe(2);
  await user.keyboard('2-34{Enter}');
  expect(input.value).toBe('-123');
  expect(slots().map(node => node.textContent)).toEqual(['-', '1', '2', '3']);
  expect(submit).not.toHaveBeenCalled();
  await user.keyboard('{Backspace}{ArrowLeft}');
  expect(active()).toBe(2);
  await user.keyboard('{Delete}5{Tab}{Enter}');
  expect(submit).not.toHaveBeenCalled();
  await user.click(button);
  expect(submit).toHaveBeenCalledExactlyOnceWith('-15');
});

it.each(['.', ','])('counts the minus and separator %s, blocks a second separator and preserves editing', async separator => {
  const { user, input, slots, active, submit } = setup();
  const button = screen.getByRole('button', { name: translations.vi.submitAnswer }) as HTMLButtonElement;
  await user.tab();
  await user.keyboard('-1' + separator);
  expect(active()).toBe(3);
  expect(button.disabled).toBe(true);
  await user.keyboard('.,57{Enter}');
  const expected = '-1' + separator + '5';
  expect(input.value).toBe(expected);
  expect(slots().map(slot => slot.textContent).join('')).toBe(expected);
  expect(submit).not.toHaveBeenCalled();
  await user.keyboard('{Backspace}');
  expect(button.disabled).toBe(true);
  await user.keyboard('5');
  await user.click(button);
  expect(submit).toHaveBeenCalledExactlyOnceWith(expected);
});

it.each(['.', ','])('requires a digit before %s even when editing a negative decimal', async separator => {
  const { user, input, submit } = setup();
  await user.tab();
  await user.keyboard(separator);
  expect(input.value).toBe('');
  await user.keyboard('-' + separator);
  expect(input.value).toBe('-');
  await user.keyboard('0' + separator + '5');
  const value = '-0' + separator + '5';
  expect(input.value).toBe(value);
  input.setSelectionRange(1, 2);
  await user.keyboard('{Delete}');
  expect(input.value).toBe(value);
  for (const index of [1, 2, 3]) {
    input.setSelectionRange(index, index + 1);
    await user.keyboard('-');
    expect(input.value).toBe(value);
  }
  await user.click(screen.getByRole('button', { name: translations.vi.submitAnswer }));
  expect(submit).toHaveBeenCalledExactlyOnceWith(value);
});

it.each(['.', ','])('blocks negative zero without losing the prefix for -0%s5', async separator => {
  const { user, input, submit } = setup();
  const button = screen.getByRole('button', { name: translations.vi.submitAnswer }) as HTMLButtonElement;
  await user.tab();
  await user.keyboard('-0');
  expect(button.disabled).toBe(true);
  expect(screen.queryByRole('status')).toBeNull();
  expect((await screen.findByRole('status')).textContent).toContain('chỉ nhập 0');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  await user.keyboard(separator + '0');
  await user.click(button);
  expect(submit).not.toHaveBeenCalled();
  await user.click(input);
  input.setSelectionRange(4, 4);
  await user.keyboard('{Backspace}5');
  expect(input.value).toBe('-0' + separator + '5');
  expect(input.getAttribute('aria-invalid')).not.toBe('true');
  await user.click(button);
  expect(submit).toHaveBeenCalledExactlyOnceWith(input.value);
});

it('requires a single zero after editing or restoring a zero draft', async () => {
  const { input, user, submit } = setup('-0');
  const button = screen.getByRole('button', { name: translations.vi.submitAnswer }) as HTMLButtonElement;
  for (const value of ['-0', '00', '0000', '0.0', '0,00']) {
    await user.clear(input);
    await user.keyboard(value);
    expect(button.disabled).toBe(true);
  }
  await user.clear(input);
  await user.keyboard('0');
  await user.click(button);
  expect(submit).toHaveBeenCalledExactlyOnceWith('0');
});

it('rejects a minus inside or after a positive number and allows one at the start', async () => {
  const { input, user } = setup('12');
  await user.tab();
  for (const index of [1, 2]) {
    input.setSelectionRange(index, index);
    await user.keyboard('-');
    expect(input.value).toBe('12');
  }
  input.setSelectionRange(0, 0);
  await user.keyboard('--');
  expect(input.value).toBe('-12');
});

it('blocks shortcut, clipboard, drop and bulk insertion without changing a draft', async () => {
  const { user, input, submit } = setup('12');
  await user.tab();
  await user.keyboard('{Control>}a{/Control}');
  await user.paste('9');
  expect(input.value).toBe('12');
  for (const shortcut of [{ ctrlKey: true, key: 'v' }, { metaKey: true, key: 'V' }, { shiftKey: true, key: 'Insert' }]) {
    expect(fireEvent.keyDown(input, shortcut)).toBe(false);
  }
  expect(fireEvent.paste(input)).toBe(false);
  expect(fireEvent.drop(input)).toBe(false);
  expect(fireEvent.contextMenu(input)).toBe(false);
  for (const inputType of ['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromDrop', 'insertReplacementText', 'insertFromYank']) {
    const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, data: '9', inputType });
    expect(input.dispatchEvent(event)).toBe(false);
    fireEvent.input(input, { inputType, data: '9', target: { value: '9' } });
    expect(input.value).toBe('12');
  }
  fireEvent.input(input, { inputType: 'insertText', data: '42', target: { value: '42' } });
  expect(input.value).toBe('12');
  await user.clear(input);
  await user.keyboard('0{Enter}');
  expect(submit).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: translations.vi.submitAnswer }));
  expect(submit).toHaveBeenCalledExactlyOnceWith('0');
});

it('supports a touch hold on the first square for keypads without a minus', async () => {
  const { user, input, slots } = setup();
  vi.spyOn(input, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 240, 60));
  const pointer = (type: string, time: number) => {
    const event = new MouseEvent(type, { bubbles: true, clientX: 25 });
    Object.defineProperties(event, { pointerType: { value: 'touch' }, timeStamp: { value: time } });
    fireEvent(input, event);
  };
  pointer('pointerdown', 1);
  pointer('pointerup', 150);
  expect(input.value).toBe('');
  pointer('pointerdown', 200);
  pointer('pointerup', 800);
  expect(input.value).toBe('-');
  fireEvent.click(input, { detail: 1, clientX: 25 });
  await user.keyboard('9');
  expect(input.value).toBe('-9');
  expect(slots()).toHaveLength(4);
});

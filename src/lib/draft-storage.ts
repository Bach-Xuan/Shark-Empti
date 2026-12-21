// Deliberately dependency-free: Auth cleanup must not import validation/AI code.
const PREFIX = 'shark:draft:v1:';
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 1_000_000;
function storage() { try { return typeof window === 'undefined' ? null : window.sessionStorage; } catch { return null; } }
const key = (owner: string, kind: string) => `${PREFIX}${encodeURIComponent(owner)}:${kind}`;
const byteLength = (value: string) => new TextEncoder().encode(value).length;
type DraftPart = 'answers' | 'cards' | 'questions';
// Keep arbitrary exam IDs out of the slot namespace, even IDs with colons.
const partKey = (owner: string, kind: string, slot: number) => key(owner, 'content:' + slot + ':' + kind);
function clearParts(target: Storage, owner: string, kind: string, keep?: number) {
  for (const slot of [0, 1]) if (slot !== keep) target.removeItem(partKey(owner, kind, slot));
}
export function removeDraft(owner: string, kind: string) {
  try {
    const target = storage();
    if (!target) return;
    const base = key(owner, kind);
    target.removeItem(base);
    clearParts(target, owner, kind);
  } catch { /* Recovery must not crash learning. */ }
}
export function readDraft<T>(owner: string, kind: string, parse: (data: unknown) => T | null): T | null {
  try {
    const raw = storage()?.getItem(key(owner, kind));
    if (!raw) return null;
    const envelopeBytes = byteLength(raw);
    if (envelopeBytes > MAX_BYTES) throw new Error('Draft too large');
    const envelope = JSON.parse(raw);
    const now = Date.now();
    if (!Number.isFinite(envelope.expiresAt) || envelope.expiresAt <= now || envelope.expiresAt > now + DRAFT_TTL_MS) throw new Error('Draft expired');
    if (envelope.part) {
      const { field, slot } = envelope.part;
      if (!['answers', 'cards', 'questions'].includes(field) || (slot !== 0 && slot !== 1)) throw new Error('Invalid draft content');
      const content = storage()?.getItem(partKey(owner, kind, slot));
      if (!content || envelopeBytes + byteLength(content) > MAX_BYTES) throw new Error('Missing or oversized content');
      envelope.data[field] = JSON.parse(content);
    }
    const value = parse(envelope.data);
    if (!value) throw new Error('Invalid draft');
    return value;
  } catch { removeDraft(owner, kind); return null; }
}
export function writeDraft(owner: string, kind: string, data: unknown): boolean {
  try {
    const target = storage();
    if (!target) return false;
    const value = JSON.stringify({ expiresAt: Date.now() + DRAFT_TTL_MS, data });
    if (byteLength(value) > MAX_BYTES) return false;
    target.setItem(key(owner, kind), value);
    clearParts(target, owner, kind);
    return true;
  } catch { return false; }
}
/** A small envelope selects one of two slots. Switch only after writing new
 * content so a quota failure leaves the last complete checkpoint readable. */
export function createProgressWriter() {
  let last: { base: string; content: unknown; slot: number; bytes: number } | undefined;
  return (owner: string, kind: string, value: unknown, field?: DraftPart) => {
    if (!field || !value || typeof value !== 'object' || !(field in value)) {
      last = undefined;
      return writeDraft(owner, kind, value);
    }
    try {
      const target = storage();
      if (!target) return false;
      const base = key(owner, kind);
      const { [field]: content, ...data } = value as Record<string, unknown>;
      const cached = last?.base === base && last.content === content ? last : undefined;
      const reuse = cached && target.getItem(partKey(owner, kind, cached.slot)) !== null ? cached : undefined;
      const serialized = reuse ? '' : JSON.stringify(content);
      const bytes = reuse?.bytes ?? byteLength(serialized);
      const slot = reuse?.slot ?? (JSON.parse(target.getItem(base) || 'null')?.part?.slot === 0 ? 1 : 0);
      const raw = JSON.stringify({ expiresAt: Date.now() + DRAFT_TTL_MS, part: { field, slot }, data });
      if (bytes + byteLength(raw) > MAX_BYTES) return false;
      if (!reuse) target.setItem(partKey(owner, kind, slot), serialized);
      try { target.setItem(base, raw); } catch {
        if (!reuse) target.removeItem(partKey(owner, kind, slot));
        return false;
      }
      if (!reuse) clearParts(target, owner, kind, slot);
      last = { base, slot, content, bytes };
      return true;
    } catch { return false; }
  };
}
export function pruneDraftsForOwner(owner: string | null) {
  try {
    const target = storage();
    if (!target) return;
    const keep = owner ? key(owner, '') : null;
    const keys = Array.from({ length: target.length }, (_, index) => target.key(index));
    for (const item of keys) if (item?.startsWith(PREFIX) && (!keep || !item.startsWith(keep))) target.removeItem(item);
  } catch { /* Storage may be disabled by browser policy. */ }
}

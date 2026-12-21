/** Match Vietnamese input even when the keyboard omits tone marks. */
export function forumSearchKey(value: string) {
  return value.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').trim().replace(/\s+/g, ' ');
}

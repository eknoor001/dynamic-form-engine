/** "1 Dec 2026, 14:05" in the user's locale. */
export function formatDate(value: string | Date): string {
  return new Date(value).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

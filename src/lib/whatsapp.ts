/** wa.me link: a direct chat when we know the number, otherwise the generic share picker. */
export function whatsappUrl(text: string, phoneE164?: string | null): string {
  const digits = phoneE164?.replace(/\D/g, "");
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

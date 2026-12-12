export function normalizeBeninPhone(value) {
  if (typeof value !== "string") return null;

  const phone = value.trim().replace(/\((\+?[0-9]+)\)/g, "$1");
  if (!/^\+?[0-9]+(?:[\s.-]+[0-9]+)*$/.test(phone)) return null;

  const digits = phone.replace(/[\s.-]/g, "");
  const match = digits.match(/^(?:(?:\+|00)?229)?(01[0-9]{8})$/);
  return match ? `229${match[1]}` : null;
}

export function buildBeninWhatsAppUrl(value) {
  const phone = normalizeBeninPhone(value);
  return phone ? `https://wa.me/${phone}` : null;
}

const MAINLAND_MOBILE_NUMBER = /(?<!\d)1[3-9]\d{9}(?!\d)/g;
const COMMON_EMAIL_ADDRESS = /\b[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+\b/gi;
const MAINLAND_IDENTITY_CARD = /(?<!\d)\d{17}[\dX](?![\dX])/gi;

const REDACTION = '[REDACTED]';

export function redactPersonalData(text: string): string {
  return text
    .replace(MAINLAND_MOBILE_NUMBER, REDACTION)
    .replace(COMMON_EMAIL_ADDRESS, REDACTION)
    .replace(MAINLAND_IDENTITY_CARD, REDACTION);
}

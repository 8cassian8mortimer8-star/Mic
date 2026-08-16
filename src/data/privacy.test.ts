import { describe, expect, it } from 'vitest';
import { redactPersonalData } from './privacy';

describe('redactPersonalData', () => {
  it('redacts mainland mobile numbers and common email addresses', () => {
    expect(redactPersonalData('联系 13812345678 或 me@example.com'))
      .toBe('联系 [REDACTED] 或 [REDACTED]');
  });

  it('redacts 18-character mainland identity-card numbers', () => {
    expect(redactPersonalData('身份证 11010519491231002X'))
      .toBe('身份证 [REDACTED]');
  });

  it('redacts every occurrence without consuming surrounding text', () => {
    expect(redactPersonalData('13812345678,a+b@example.co.uk;11010519491231002x'))
      .toBe('[REDACTED],[REDACTED];[REDACTED]');
  });
});

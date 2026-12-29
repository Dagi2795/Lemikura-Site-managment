import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatAddisAbabaDateTime,
  formatEthiopianTime,
  getEthiopianGreeting,
  gregorianToEthiopianDate,
  normalizePhoneToE164,
  startSiteVisitSchema,
  tryNormalizePhoneToE164,
} from './index';

test('normalizePhoneToE164 converts Ethiopian local and +251 formats cleanly', () => {
  assert.equal(normalizePhoneToE164('0911234567'), '+251911234567');
  assert.equal(normalizePhoneToE164('0712345678'), '+251712345678');
  assert.equal(normalizePhoneToE164('+251 91 234 5678'), '+251912345678');
  assert.equal(normalizePhoneToE164('251912345678'), '+251912345678');
  assert.equal(normalizePhoneToE164('011-551-0204'), '+251115510204');
  assert.equal(normalizePhoneToE164('911234567'), '+251911234567');
});

test('normalizePhoneToE164 rejects ambiguous or invalid numbers', () => {
  assert.equal(tryNormalizePhoneToE164('12345'), null);
  assert.equal(tryNormalizePhoneToE164('091123'), null);
  assert.equal(tryNormalizePhoneToE164('+2519123'), null);
  assert.equal(tryNormalizePhoneToE164('abc'), null);
});

test('startSiteVisitSchema requires permitNumber, Lemi Kura subCity, woreda, and rejects other sub-cities', () => {
  const parsed = startSiteVisitSchema.parse({
    permitNumber: ' AA-LK-2026-04182 ',
    siteName: 'Lemi Kura Site Annex',
    siteAddress: 'Ayat Road',
    subCity: 'Lemi Kura',
    woreda: '03',
    purpose: 'Structural inspection',
    moneyRequested: '1500.50',
  });
  assert.equal(parsed.permitNumber, 'AA-LK-2026-04182');
  assert.equal(parsed.subCity, 'Lemi Kura');
  assert.equal(parsed.moneyRequested, 1500.5);
  assert.equal('latitude' in parsed, false);
  assert.equal('longitude' in parsed, false);

  const withoutSiteName = startSiteVisitSchema.parse({
    permitNumber: 'AA-LK-2026-04183',
    siteAddress: 'Ayat Road',
    subCity: 'Lemi Kura',
    woreda: '03',
    purpose: 'Structural inspection',
    moneyRequested: 0,
  });
  assert.equal(withoutSiteName.siteName, '');

  assert.throws(() =>
    startSiteVisitSchema.parse({
      permitNumber: 'AA-LK-2026-04184',
      siteAddress: 'Ayat Road',
      subCity: 'Lemi Kura',
      woreda: '03',
      purpose: 'Structural inspection',
    }),
  );

  assert.throws(() =>
    startSiteVisitSchema.parse({
      permitNumber: 'AA-BL-2026-00001',
      siteName: 'Other Site',
      siteAddress: 'Other St',
      subCity: 'Bole',
      woreda: '03',
      purpose: 'Inspection',
      moneyRequested: 500,
    }),
  );
});

test('formatAddisAbabaDateTime renders UTC timestamp in Ethiopian Calendar and Ethiopian Time', () => {
  // 2026-12-03T11:30:00Z = 14:30 EAT = Hidar 24, 2019 E.C. · 8:30 Afternoon
  const ec = gregorianToEthiopianDate(2026, 9, 11);
  assert.deepEqual({ year: ec.year, month: ec.month, day: ec.day, monthName: ec.monthName }, {
    year: 2019,
    month: 1,
    day: 1,
    monthName: 'Meskerem',
  });

  const output = formatAddisAbabaDateTime('2026-12-03T11:30:00.000Z');
  assert.equal(output, 'Hidar 24, 2019 E.C. · 8:30 Afternoon');
  assert.equal(formatEthiopianTime('2026-12-03T04:05:00.000Z'), '1:05 Morning');
  assert.equal(getEthiopianGreeting(new Date('2026-12-03T06:00:00.000Z')), 'Good morning,');
  assert.equal(getEthiopianGreeting(new Date('2026-12-03T11:00:00.000Z')), 'Good afternoon,');
  assert.equal(getEthiopianGreeting(new Date('2026-12-03T15:00:00.000Z')), 'Good evening,');

  // Amharic script formatting
  assert.equal(ec.monthNameAm, 'መስከረም');
  assert.equal(
    formatAddisAbabaDateTime('2026-12-03T11:30:00.000Z', 'am'),
    'ኅዳር 24, 2019 ዓ.ም. · 8:30 ከሰዓት',
  );
  assert.equal(formatEthiopianTime('2026-12-03T04:05:00.000Z', false, 'am'), '1:05 ጠዋት');
  assert.equal(getEthiopianGreeting(new Date('2026-12-03T06:00:00.000Z'), 'am'), 'እንደምን አደሩ፣');
  assert.equal(getEthiopianGreeting(new Date('2026-12-03T11:00:00.000Z'), 'am'), 'እንደምን ዋሉ፣');
  assert.equal(getEthiopianGreeting(new Date('2026-12-03T15:00:00.000Z'), 'am'), 'እንደምን አመሹ፣');
});

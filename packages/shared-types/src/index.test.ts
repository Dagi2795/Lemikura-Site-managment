import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADDIS_ABABA_SUB_CITIES,
  APP_NAME,
  createHealthPayload,
  DISPLAY_TIMEZONE,
  PERMISSION_CATALOG,
} from './index';

test('createHealthPayload returns UTC ISO timestamp and Addis Ababa display timezone', () => {
  const fixedDate = new Date('2026-12-02T12:00:00.000Z');
  const payload = createHealthPayload(APP_NAME, fixedDate);

  assert.equal(payload.status, 'ok');
  assert.equal(payload.service, 'Lemikura Site Tracker');
  assert.equal(payload.timezone, DISPLAY_TIMEZONE);
  assert.equal(payload.timestampUtc, '2026-12-02T12:00:00.000Z');
});

test('permission catalog has unique codes and sub-city list is restricted to Lemi Kura only', () => {
  const codes = new Set(PERMISSION_CATALOG.map((p) => p.code));
  assert.equal(codes.size, PERMISSION_CATALOG.length);
  assert.deepEqual([...ADDIS_ABABA_SUB_CITIES], ['Lemi Kura']);
});

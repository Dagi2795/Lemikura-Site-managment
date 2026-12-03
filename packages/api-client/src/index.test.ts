import assert from 'node:assert/strict';
import test from 'node:test';
import { createApiClient } from './index';

test('createApiClient builds export URLs with filters', () => {
  const client = createApiClient({
    baseUrl: 'http://localhost:3000/',
    getAccessToken: () => 'token',
    getRefreshToken: () => null,
  });

  const url = client.buildExportUrl('pdf', { subCity: 'Lemi Kura', status: 'completed' });
  assert.equal(url, 'http://localhost:3000/api/v1/exports/visits/pdf?subCity=Lemi+Kura&status=completed');
});

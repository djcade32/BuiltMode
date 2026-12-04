import { getUpdateStatus, parseVersionPolicy } from '@/lib/app-version';
import { fetchVersionPolicy } from '@/services/app-version-service';
import { isOptionalUpdateDismissed } from '@/stores/app-version-store';
import { getDocFromServer } from 'firebase/firestore';

jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDocFromServer: jest.fn() }));
const policy = {
  latestVersion: '2.10.0', minimumSupportedVersion: '2.1.0',
  storeUrl: 'https://apps.apple.com/us/app/builtmode/id6785689135',
};
beforeEach(() => jest.clearAllMocks());
test.each([
  ['2.0.0', 'required'], ['2.1.0', 'optional'], ['2.9.0', 'optional'],
  ['2.10.0', 'up_to_date'], ['3.0.0', 'up_to_date'], [null, 'up_to_date'], ['broken', 'up_to_date'],
])('compares installed %s as %s', (version, status) => {
  expect(getUpdateStatus(version, policy)).toBe(status);
});
test.each([
  { latestVersion: 'invalid' }, { minimumSupportedVersion: '3.0.0' }, { releaseNotes: 7 },
  { storeUrl: 'https://evil.example/id6785689135' },
  { storeUrl: 'https://apps.apple.com/app/id123' },
  { storeUrl: 'javascript:alert(1)' },
])('rejects invalid policy %j', (change) => {
  expect(parseVersionPolicy({ ...policy, ...change }, 'ios')).toBeNull();
});
test('validates Android separately', () => {
  const android = { ...policy, storeUrl: 'https://play.google.com/store/apps/details?id=com.djcade32.BuiltMode' };
  expect(parseVersionPolicy(android, 'android')).toEqual(android);
  expect(parseVersionPolicy(policy, 'android')).toBeNull();
});
test('fetches only the requested platform policy', async () => {
  jest.mocked(getDocFromServer).mockResolvedValue({ exists: () => true, data: () => ({ ios: policy }) } as any);
  expect(await fetchVersionPolicy('ios')).toEqual(policy);
  expect(await fetchVersionPolicy('android')).toBeNull();
});
test('missing document disables restrictions; invalid data and network errors are distinct', async () => {
  jest.mocked(getDocFromServer).mockResolvedValue({ exists: () => false } as any);
  expect(await fetchVersionPolicy('ios')).toBeNull();
  jest.mocked(getDocFromServer).mockResolvedValue({ exists: () => true, data: () => ({ ios: {} }) } as any);
  await expect(fetchVersionPolicy('ios')).rejects.toThrow('Invalid');
  jest.mocked(getDocFromServer).mockRejectedValue(new Error('offline'));
  await expect(fetchVersionPolicy('ios')).rejects.toThrow('offline');
});
test('a stalled server read times out', async () => {
  jest.useFakeTimers();
  try {
    jest.mocked(getDocFromServer).mockReturnValue(new Promise(() => {}));
    const result = expect(fetchVersionPolicy('ios')).rejects.toThrow('timed out');
    await jest.advanceTimersByTimeAsync(8000);
    await result;
  } finally { jest.useRealTimers(); }
});
test('dismissals last 24 hours, apply only to the same version, and reject future timestamps', () => {
  const dismissal = { version: '2.10.0', at: 1000 };
  expect(isOptionalUpdateDismissed(dismissal, '2.10.0', 2000)).toBe(true);
  expect(isOptionalUpdateDismissed(dismissal, '2.11.0', 2000)).toBe(false);
  expect(isOptionalUpdateDismissed(dismissal, '2.10.0', 86401000)).toBe(false);
  expect(isOptionalUpdateDismissed(dismissal, '2.10.0', 0)).toBe(false);
});

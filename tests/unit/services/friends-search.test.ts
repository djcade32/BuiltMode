import { getUserFriends } from '@/services/social-service';
import { getDocs, getDoc } from 'firebase/firestore';

jest.mock('@/lib/firebase', () => ({ db: {}, functions: {} }));
jest.mock('firebase/firestore', () => ({
  collection: (_db: unknown, path: string) => ({ path }),
  query: (ref: object, ...constraints: unknown[]) => ({ ...ref, constraints }),
  where: (field: string, op: string, value: unknown) => ({ field, op, value }),
  documentId: () => '__name__',
  orderBy: (field: string, direction: string) => ({ orderBy: field, direction }),
  limit: (count: number) => ({ limit: count }),
  startAfter: (cursor: unknown) => ({ cursor }),
  getDocs: jest.fn(), getDoc: jest.fn(),
}));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
let profiles: Record<string, Record<string, unknown>>;
let ids: string[];
beforeEach(() => {
  jest.clearAllMocks();
  ids = Array.from({ length: 25 }, (_, i) => `friend-${i}`);
  profiles = Object.fromEntries(ids.map(id => [id, { usernameLower: `user_${id}` }]));
  profiles['friend-0'] = { usernameLower: 'cade' };
  profiles['friend-12'] = { usernameLower: 'CADE_runner' };
  profiles['friend-24'] = { usernameLower: 'djcade32' };
  profiles.stranger = { usernameLower: 'cade_stranger' };
  jest.mocked(getDocs).mockImplementation(async (ref: any) => {
    if (ref.path === 'users/me/friends') {
      const pageSize = ref.constraints?.find((c: any) => c.limit)?.limit;
      return { docs: ids.slice(0, pageSize).map(id => ({ id })) } as any;
    }
    const requested = ref.constraints.find((c: any) => c.op === 'in').value as string[];
    return { docs: requested.filter(id => profiles[id]).map(id => ({ id, data: () => profiles[id] })) } as any;
  });
});
test.each(['cade', ' CADE ', ' @CaDe '])('finds all partial matches for %s beyond the initial page', async searchTerm => {
  const result = await getUserFriends({ params: { uid: 'me', searchTerm } });
  expect(result.friends.map(friend => friend.uid)).toEqual(['friend-0', 'friend-12', 'friend-24']);
  expect(result.total).toBe(3);
  expect(result.nextCursor).toBeNull();
  expect(getDoc).not.toHaveBeenCalled();
});
test('supports one-character and suffix matches', async () => {
  expect((await getUserFriends({ params: { uid: 'me', searchTerm: 'c' } })).total).toBe(3);
  expect((await getUserFriends({ params: { uid: 'me', searchTerm: '32' } })).friends[0].uid).toBe('friend-24');
});
test.each(['norman', 'CADE', 'Norman Cade', "o'neil"])('finds a friend by part of their name: %s', async searchTerm => {
  profiles = {
    'friend-3': { usernameLower: 'ironlifter', displayName: 'Norman Cade' },
    'friend-22': { usernameLower: 'runner', displayName: "Cade O'Neil Norman" },
    stranger: { usernameLower: 'someone', displayName: "Norman Cade O'Neil" },
  };
  const expected = { norman: ['friend-3', 'friend-22'], CADE: ['friend-3', 'friend-22'], 'Norman Cade': ['friend-3'], "o'neil": ['friend-22'] };
  const result = await getUserFriends({ params: { uid: 'me', searchTerm } });
  expect(result.friends.map(friend => friend.uid)).toEqual(expected[searchTerm as keyof typeof expected]);
});
test('lists a friend once when both their name and username match', async () => {
  profiles['friend-0'] = { usernameLower: 'cade', displayName: 'Cade' };
  expect((await getUserFriends({ params: { uid: 'me', searchTerm: 'cade' } })).total).toBe(3);
});
test('returns no matches without including non-friends or incomplete profiles', async () => {
  delete profiles['friend-24'];
  profiles['friend-12'] = {};
  expect((await getUserFriends({ params: { uid: 'me', searchTerm: 'stranger' } })).total).toBe(0);
  expect((await getUserFriends({ params: { uid: 'me', searchTerm: 'cade' } })).total).toBe(1);
});
test('empty friends list does not request profiles', async () => {
  ids = [];
  expect(await getUserFriends({ params: { uid: 'me', searchTerm: 'a' } })).toEqual({ friends: [], total: 0, nextCursor: null });
  expect(getDocs).toHaveBeenCalledTimes(1);
});
test('empty search preserves the normal first page', async () => {
  const result = await getUserFriends({ params: { uid: 'me', searchTerm: '  ' } });
  expect(result.friends).toHaveLength(20);
  expect(result.nextCursor).toEqual({ id: 'friend-19' });
});
test('failed reads reject rather than reporting no matches', async () => {
  jest.mocked(getDocs).mockRejectedValueOnce(new Error('Offline'));
  await expect(getUserFriends({ params: { uid: 'me', searchTerm: 'cade' } })).rejects.toThrow('Offline');
});

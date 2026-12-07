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
test.each(['cade', ' CADE ', ' @CaDe '])('finds all partial matches for %s beyond the initial page', async searchUsername => {
  const result = await getUserFriends({ params: { uid: 'me', searchUsername } });
  expect(result.friends.map(friend => friend.uid)).toEqual(['friend-0', 'friend-12', 'friend-24']);
  expect(result.total).toBe(3);
  expect(result.nextCursor).toBeNull();
  expect(getDoc).not.toHaveBeenCalled();
});
test('supports one-character and suffix matches', async () => {
  expect((await getUserFriends({ params: { uid: 'me', searchUsername: 'c' } })).total).toBe(3);
  expect((await getUserFriends({ params: { uid: 'me', searchUsername: '32' } })).friends[0].uid).toBe('friend-24');
});
test('returns no matches without including non-friends or incomplete profiles', async () => {
  delete profiles['friend-24'];
  profiles['friend-12'] = {};
  expect((await getUserFriends({ params: { uid: 'me', searchUsername: 'stranger' } })).total).toBe(0);
  expect((await getUserFriends({ params: { uid: 'me', searchUsername: 'cade' } })).total).toBe(1);
});
test('empty friends list does not request profiles', async () => {
  ids = [];
  expect(await getUserFriends({ params: { uid: 'me', searchUsername: 'a' } })).toEqual({ friends: [], total: 0, nextCursor: null });
  expect(getDocs).toHaveBeenCalledTimes(1);
});
test('empty search preserves the normal first page', async () => {
  const result = await getUserFriends({ params: { uid: 'me', searchUsername: '  ' } });
  expect(result.friends).toHaveLength(20);
  expect(result.nextCursor).toEqual({ id: 'friend-19' });
});
test('failed reads reject rather than reporting no matches', async () => {
  jest.mocked(getDocs).mockRejectedValueOnce(new Error('Offline'));
  await expect(getUserFriends({ params: { uid: 'me', searchUsername: 'cade' } })).rejects.toThrow('Offline');
});

import { FlatList } from 'react-native';
import FriendsList from '@/app/(protected)/(tabs)/(feed)/friendsList';
import { getUserFriends } from '@/services/social-service';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/components/crews/CrewsTab', () => {
  const { Text } = require('react-native');
  return ({ invitationCrewId }: { invitationCrewId?: string }) => <Text>{`Crews tab ${invitationCrewId ?? ''}`}</Text>;
});
jest.mock('@/hooks/crews/useCrewInvitations', () => ({ useCrewInvitations: () => ({ data: [] }) }));
jest.mock('@/stores/user-store', () => ({ useUserStore: () => ({ user: { uid: 'me' } }) }));
jest.mock('@/services/social-service', () => ({
  getUserFriends: jest.fn(), getIncomingFriendRequests: jest.fn().mockResolvedValue([]),
  getSentFriendRequests: jest.fn().mockResolvedValue([]), cancelFriendRequest: jest.fn(),
  removeFriend: jest.fn(), respondToFriendRequest: jest.fn(),
}));
jest.mock('@/components/feed/friendsList/FriendRequestsSheet', () => () => null);
jest.mock('@/components/feed/friendsList/IncomingRequestsButton', () => () => null);
jest.mock('@/components/feed/friendsList/SentRequestsButton', () => () => null);
jest.mock('@/components/feed/friendsList/FriendsListCard', () => {
  const { Text } = require('react-native');
  return ({ username }: { username: string }) => <Text>{username}</Text>;
});
let client: QueryClient;
const show = async () => {
  render(<QueryClientProvider client={client}><FriendsList /></QueryClientProvider>);
  await screen.findByText('djcade32');
};
beforeEach(() => {
  mockParams = {};
  jest.useFakeTimers();
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(getUserFriends).mockImplementation(async ({ params }) => ({
    friends: params.searchTerm === 'nomatch' ? [] : [{ uid: 'friend', usernameLower: 'djcade32' }],
    total: params.searchTerm === 'nomatch' ? 0 : 1, nextCursor: null,
  }));
});
afterEach(() => { cleanup(); client.clear(); jest.useRealTimers(); });
const input = () => screen.getByPlaceholderText('Search by name or username');
const advance = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };

test('waits 300 ms before searching and has no search button', async () => {
  await show();
  expect(screen.queryByLabelText('Search friends')).toBeNull();
  fireEvent.changeText(input(), 'c');
  await advance(299);
  expect(getUserFriends).toHaveBeenCalledTimes(1);
  await advance(1);
  expect(getUserFriends).toHaveBeenLastCalledWith({ params: { uid: 'me', searchTerm: 'c' } });
});

test.each(['Norman Cade', "O'Neil", 'José'])('searches for a full name like %s', async name => {
  await show();
  fireEvent.changeText(input(), name);
  await advance(300);
  expect(getUserFriends).toHaveBeenLastCalledWith({ params: { uid: 'me', searchTerm: name.toLowerCase() } });
});

test('rapid typing restarts the debounce and only searches the final normalized value', async () => {
  await show();
  fireEvent.changeText(input(), 'c');
  await advance(200);
  fireEvent.changeText(input(), 'ca');
  await advance(200);
  fireEvent.changeText(input(), ' @CaDe ');
  await advance(299);
  expect(getUserFriends).toHaveBeenCalledTimes(1);
  await advance(1);
  expect(getUserFriends).toHaveBeenCalledTimes(2);
  expect(getUserFriends).toHaveBeenLastCalledWith({ params: { uid: 'me', searchTerm: 'cade' } });
});

test('clearing restores the normal list immediately and cancels a queued search', async () => {
  await show();
  fireEvent.changeText(input(), 'nomatch');
  await advance(300);
  await screen.findByText('No match found');
  fireEvent.changeText(input(), 'new');
  await advance(200);
  fireEvent.changeText(input(), '');
  // No debounce delay is needed to show the cached unfiltered list.
  expect(screen.getByText('djcade32')).toBeTruthy();
  await advance(300);
  expect(getUserFriends).not.toHaveBeenCalledWith({ params: { uid: 'me', searchTerm: 'new' } });
  expect(getUserFriends).toHaveBeenLastCalledWith({ params: { uid: 'me', searchTerm: '' } });
});

test('keeps the same input mounted and editable while results load', async () => {
  await show();
  const originalInput = input();
  jest.mocked(getUserFriends).mockReturnValueOnce(new Promise(() => {}));
  fireEvent.changeText(input(), 'slow');
  await advance(300);
  expect(screen.getByLabelText('Loading friends')).toBeTruthy();
  expect(input()).toBe(originalInput);
  fireEvent.changeText(input(), 'cade');
  expect(input().props.value).toBe('cade');
  await advance(300);
  await screen.findByText('djcade32');
});

test('late results from an older query do not replace the current results', async () => {
  await show();
  let resolveOld!: (value: any) => void;
  jest.mocked(getUserFriends).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
  fireEvent.changeText(input(), 'old');
  await advance(300);
  fireEvent.changeText(input(), 'nomatch');
  await advance(300);
  await screen.findByText('No match found');
  await act(async () => resolveOld({ friends: [{ uid: 'old', usernameLower: 'olduser' }], total: 1, nextCursor: null }));
  expect(screen.queryByText('olduser')).toBeNull();
  expect(screen.getByText('No match found')).toBeTruthy();
});

test('users can search again after a failed request', async () => {
  await show();
  jest.mocked(getUserFriends).mockRejectedValueOnce(new Error('Offline'));
  fireEvent.changeText(input(), 'fail');
  await advance(300);
  await screen.findByText('Error loading friends.');
  fireEvent.changeText(input(), 'cade');
  await advance(300);
  await screen.findByText('djcade32');
});

test('does not submit empty searches', async () => {
  await show();
  for (const value of [' ', '@']) {
    fireEvent.changeText(input(), value);
    await advance(300);
  }
  expect(getUserFriends).toHaveBeenCalledTimes(1);
});

test('cancels the debounce when leaving the screen', async () => {
  const view = render(<QueryClientProvider client={client}><FriendsList /></QueryClientProvider>);
  await screen.findByText('djcade32');
  fireEvent.changeText(input(), 'cade');
  view.unmount();
  await advance(300);
  expect(getUserFriends).toHaveBeenCalledTimes(1);
});

test('hides friend requests immediately while typing and restores them when cleared', async () => {
  await show();
  const originalInput = input();
  expect(screen.getByText('FRIEND REQUESTS')).toBeTruthy();
  fireEvent.changeText(input(), 'c');
  expect(screen.queryByText('FRIEND REQUESTS')).toBeNull();
  expect(getUserFriends).toHaveBeenCalledTimes(1);
  expect(input()).toBe(originalInput);
  await advance(300);
  expect(screen.queryByText('FRIEND REQUESTS')).toBeNull();
  fireEvent.changeText(input(), '');
  expect(screen.getByText('FRIEND REQUESTS')).toBeTruthy();
  expect(input()).toBe(originalInput);
});

test('hides friend requests as soon as the search bar is tapped, before typing', async () => {
  await show();
  const originalInput = input();
  fireEvent(input(), 'focus');
  expect(screen.queryByText('FRIEND REQUESTS')).toBeNull();
  // The same input must stay mounted, or the keyboard would close.
  expect(input()).toBe(originalInput);
  expect(screen.getByText('djcade32')).toBeTruthy();

  fireEvent(input(), 'blur');
  expect(screen.getByText('FRIEND REQUESTS')).toBeTruthy();
});

test('keeps friend requests hidden after the keyboard closes while there is a search', async () => {
  await show();
  fireEvent(input(), 'focus');
  fireEvent.changeText(input(), 'cade');
  fireEvent(input(), 'blur');
  expect(screen.queryByText('FRIEND REQUESTS')).toBeNull();
});

test('friend requests are back after leaving for Crews with the search bar focused', async () => {
  await show();
  fireEvent(input(), 'focus');
  fireEvent.press(screen.getByLabelText('Crews'));
  fireEvent.press(screen.getByLabelText('Friends'));
  expect(screen.getByText('FRIEND REQUESTS')).toBeTruthy();
});

test('keeps the search input outside the scrolling friends list', async () => {
  await show();
  const list = screen.UNSAFE_getByType(FlatList);
  expect(list.findAllByProps({ placeholder: 'Search by name or username' })).toHaveLength(0);
  const originalInput = input();
  fireEvent.scroll(list, { nativeEvent: { contentOffset: { y: 200, x: 0 },
    contentSize: { height: 1000, width: 390 }, layoutMeasurement: { height: 400, width: 390 } } });
  expect(input()).toBe(originalInput);
  fireEvent.changeText(input(), 'cade');
  await advance(300);
  expect(getUserFriends).toHaveBeenLastCalledWith({ params: { uid: 'me', searchTerm: 'cade' } });
});

test('a crew notification opens the Crews side and passes the invitation along', async () => {
  mockParams = { tab: 'crews', crewId: 'crew1' };
  render(<QueryClientProvider client={client}><FriendsList /></QueryClientProvider>);
  expect(await screen.findByText('Crews tab crew1')).toBeTruthy();
  expect(screen.queryByPlaceholderText('Search by name or username')).toBeNull();
});

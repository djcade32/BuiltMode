import WorkoutCompleteFeedItem from '@/components/feed/feedItems/WorkoutCompleteFeedItem';
import { getFeedItemRespectInfo, respectFeedPost } from '@/services/social-service';
import { useUserStore } from '@/stores/user-store';
import type { FeedItem } from '@/packages/shared/src/types/social';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

jest.mock('@/services/social-service', () => ({ respectFeedPost: jest.fn(), getFeedItemRespectInfo: jest.fn() }));
jest.mock('@/components/ui/Avatar', () => () => null);
jest.mock('@/hooks/user/usePublicProfile', () => ({ usePublicProfile: () => ({ profile: null }) }));
jest.mock('@/components/feed/ReportPostModal', () => () => null);
jest.mock('@/components/feed/feedItems/WeeklyProgressBar', () => () => null);
jest.mock('react-native-linear-gradient', () => require('react-native').View);
jest.mock('@/components/feed/FeedItemRespectUsersSheet', () => function MockRespectUsersSheet({ visible }: { visible: boolean }) {
  const { Text } = require('react-native');
  return visible ? <Text>Respect users sheet</Text> : null;
});

const post = { feedItemId: 'post1', actorUid: 'bob', actorUsername: 'bob', actorDisplayName: 'Bob', workoutName: 'Leg Day', workoutId: 'w1', completedAt: { seconds: 1, nanoseconds: 0 } } as FeedItem;
const key = (uid = 'alice') => ['feed-items-respected-info', post.feedItemId, { params: { uid, feedItemId: post.feedItemId } }];
let client: QueryClient;
let resolveRequest: (result: { success: boolean }) => void;
let rejectRequest: (error: Error) => void;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  useUserStore.setState({ user: { uid: 'alice' } as any });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity }, mutations: { retry: false, gcTime: 0 } } });
  client.setQueryData(key(), { isRespected: false, respectCount: 3 });
  jest.mocked(getFeedItemRespectInfo).mockResolvedValue({ isRespected: true, respectCount: 4 });
  jest.mocked(respectFeedPost).mockImplementation(() => new Promise((resolve, reject) => {
    resolveRequest = resolve;
    rejectRequest = reject;
  }));
});
afterEach(async () => {
  await waitFor(() => expect(client.isMutating()).toBe(0));
  cleanup();
  client.clear();
  jest.restoreAllMocks();
});
const renderCard = (item = post) => render(<QueryClientProvider client={client}><WorkoutCompleteFeedItem feedItem={item} /></QueryClientProvider>);

test('immediately adds respect and reconciles after success', async () => {
  renderCard();
  fireEvent.press(screen.getByLabelText('Respect this post'));
  await waitFor(() => expect(screen.getByLabelText('Remove respect from this post')).toBeTruthy());
  expect(screen.getByText('4')).toBeTruthy();
  expect(client.getQueryData(key())).toEqual({ isRespected: true, respectCount: 4 });
  expect(getFeedItemRespectInfo).not.toHaveBeenCalled();
  await act(async () => resolveRequest({ success: true }));
  await waitFor(() => expect(getFeedItemRespectInfo).toHaveBeenCalled());
  expect(Alert.alert).not.toHaveBeenCalled();
});

test.each([false, true])('rolls back a failed toggle from respected=%s and allows retry', async (isRespected) => {
  const previous = { isRespected, respectCount: 3 };
  client.setQueryData(key(), previous);
  renderCard();
  const originalLabel = isRespected ? 'Remove respect from this post' : 'Respect this post';
  fireEvent.press(screen.getByLabelText(originalLabel));
  await waitFor(() => expect(respectFeedPost).toHaveBeenCalledTimes(1));
  expect(client.getQueryData(key())).toEqual({ isRespected: !isRespected, respectCount: isRespected ? 2 : 4 });
  await act(async () => rejectRequest(new Error('Network failed')));
  await waitFor(() => expect(screen.getByLabelText(originalLabel)).toBeTruthy());
  expect(client.getQueryData(key())).toEqual(previous);
  expect(Alert.alert).toHaveBeenCalledWith('Respect failed', 'Unable to update respect. Please try again.');
  fireEvent.press(screen.getByLabelText(originalLabel));
  await waitFor(() => expect(respectFeedPost).toHaveBeenCalledTimes(2));
  await act(async () => rejectRequest(new Error('Still offline')));
});

test('rapid taps send only one toggle', async () => {
  renderCard();
  const button = screen.getByLabelText('Respect this post');
  act(() => { fireEvent.press(button); fireEvent.press(button); });
  await waitFor(() => expect(respectFeedPost).toHaveBeenCalledTimes(1));
  await act(async () => resolveRequest({ success: true }));
});

test('does not change another viewer’s cached respect state', async () => {
  const other = { isRespected: true, respectCount: 3 };
  client.setQueryData(key('charlie'), other);
  renderCard();
  fireEvent.press(screen.getByLabelText('Respect this post'));
  await waitFor(() => expect(respectFeedPost).toHaveBeenCalledTimes(1));
  expect(client.getQueryData(key('charlie'))).toEqual(other);
  await act(async () => rejectRequest(new Error('Failed')));
  expect(client.getQueryData(key('charlie'))).toEqual(other);
});

test('owners still open the respect list without toggling', () => {
  renderCard({ ...post, actorUid: 'alice' });
  fireEvent.press(screen.getByLabelText('View 3 people who respected this post'));
  expect(screen.getByText('Respect users sheet')).toBeTruthy();
  expect(respectFeedPost).not.toHaveBeenCalled();
});

test('waits for initial respect info instead of guessing the current state', () => {
  client.removeQueries({ queryKey: key(), exact: true });
  jest.mocked(getFeedItemRespectInfo).mockReturnValue(new Promise(() => {}));
  renderCard();
  fireEvent.press(screen.getByLabelText('Respect this post'));
  expect(respectFeedPost).not.toHaveBeenCalled();
});

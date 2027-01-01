import WorkoutNameSheet from "@/components/workout/WorkoutNameSheet";
import { makeExercise } from "../../test-utils/workout-fixtures";
import WorkoutHistoryDetails from '@/app/(protected)/(workoutHistoryDetails)/[sessionId]';
import WorkoutCompleteFeedItem from '@/components/feed/feedItems/WorkoutCompleteFeedItem';
import { getFeedItemRespectInfo, respectFeedPost } from '@/services/social-service';
import { useUserStore } from '@/stores/user-store';
import type { FeedItem } from '@/packages/shared/src/types/social';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

const mockSaveTemplate = jest.fn();
const mockSetInitialWorkout = jest.fn();

jest.mock('@expo/vector-icons', () => ({ MaterialIcons: 'MaterialIcons', MaterialCommunityIcons: 'MaterialCommunityIcons', FontAwesome: 'FontAwesome', FontAwesome6: 'FontAwesome6' }));
jest.mock('@/stores/workout-store', () => ({ useWorkoutStore: () => ({ saveWorkoutAsTemplate: mockSaveTemplate, setInitialWorkout: mockSetInitialWorkout }) }));
jest.mock('@/services/social-service', () => ({ respectFeedPost: jest.fn(), getFeedItemRespectInfo: jest.fn() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), push: jest.fn() }), useLocalSearchParams: () => ({ sessionId: 'w1' }) }));

jest.mock('@/components/ui/Avatar', () => () => null);
jest.mock('@/hooks/user/usePublicProfile', () => ({ usePublicProfile: () => ({ profile: null }) }));
jest.mock('@/components/feed/ReportPostModal', () => () => null);
jest.mock('@/components/workout/ShareWorkoutSheet', () => () => null);
jest.mock('@/components/feed/feedItems/WeeklyProgressBar', () => () => null);
jest.mock('react-native-linear-gradient', () => require('react-native').View);
jest.mock('@/components/feed/FeedItemRespectUsersSheet', () => function MockRespectUsersSheet() {
  const { Text } = require('react-native');
  return <Text>Respect users sheet</Text>;
});

const post = { feedItemId: 'workout_bob_w1', actorUid: 'bob', actorUsername: 'bob', actorDisplayName: 'Bob', workoutName: 'Leg Day', workoutId: 'w1', completedAt: { seconds: 1, nanoseconds: 0 } } as FeedItem;
const key = (uid = 'alice') => ['feed-items-respected-info', post.feedItemId, { params: { uid, feedItemId: post.feedItemId } }];
let client: QueryClient;
let resolveRequest: (result: { success: boolean }) => void;
let rejectRequest: (error: Error) => void;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  useUserStore.setState({ user: { uid: 'alice' } as any });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity }, mutations: { retry: false, gcTime: 0 } } });
  client.setQueryData(['workout', 'w1', { params: { sessionId: 'w1' } }], { uid: 'bob', sessionId: 'w1', name: 'Leg Day', workoutType: 'strength', duration: 60, exercises: [] });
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
const renderCard = () => render(<QueryClientProvider client={client}><WorkoutHistoryDetails /></QueryClientProvider>);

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
  client.setQueryData(['workout', 'w1', { params: { sessionId: 'w1' } }], { uid: 'alice', sessionId: 'w1', name: 'Leg Day', workoutType: 'strength', duration: 60, exercises: [] });
  client.setQueryData(['feed-items-respected-info', 'workout_alice_w1', { params: { uid: 'alice', feedItemId: 'workout_alice_w1' } }], { isRespected: false, respectCount: 3 });
  renderCard();
  fireEvent.press(screen.getByLabelText('View 3 people who respected this post'));
  expect(screen.getByText('Respect users sheet')).toBeTruthy();
  expect(respectFeedPost).not.toHaveBeenCalled();
});

test('waits for initial respect info instead of guessing the current state', () => {
  client.removeQueries({ queryKey: key(), exact: true });
  jest.mocked(getFeedItemRespectInfo).mockReturnValue(new Promise(() => {}));
  renderCard();
  expect(screen.queryByLabelText('Respect this post')).toBeNull();
  expect(respectFeedPost).not.toHaveBeenCalled();
});


test('details and feed share optimistic state and cannot toggle concurrently', async () => {
  render(<QueryClientProvider client={client}>
    <WorkoutHistoryDetails />
    <WorkoutCompleteFeedItem feedItem={post} />
  </QueryClientProvider>);
  const buttons = screen.getAllByLabelText('Respect this post');
  act(() => { fireEvent.press(buttons[0]); fireEvent.press(buttons[1]); });
  await waitFor(() => expect(screen.getAllByLabelText('Remove respect from this post')).toHaveLength(2));
  expect(respectFeedPost).toHaveBeenCalledTimes(1);
  await act(async () => rejectRequest(new Error('Network failed')));
  await waitFor(() => expect(screen.getAllByLabelText('Respect this post')).toHaveLength(2));
  expect(Alert.alert).toHaveBeenCalledTimes(1);
});


test.each(["alice", "bob"])("history groups pairs and copying preserves the viewer’s note access (owner %s)", (owner) => {
  const exercises = [makeExercise({ id: "a", name: "Press", supersetId: "pair", notes: "Private press note" }),
    makeExercise({ id: "b", name: "Row", metricType: "reps_only", supersetId: "pair", notes: "Private row note" })];
  client.setQueryData(['workout', 'w1', { params: { sessionId: 'w1' } }], {
    uid: owner, sessionId: "w1", name: "Paired Workout", workoutType: "strength", duration: 60, exercises, notes: "Private workout note",
  });
  const view = renderCard();
  expect(view.getByText("SUPERSET A")).toBeTruthy();
  expect(view.getByText("A1")).toBeTruthy();
  expect(view.getByText("A2")).toBeTruthy();
  expect(view.getAllByText("Set 1")).toHaveLength(2);
  expect(Boolean(view.queryByText("Private press note"))).toBe(owner === "alice");
  fireEvent.press(view.getByText("Copy Workout"));
  const copied = mockSetInitialWorkout.mock.calls[0][0];
  expect(copied.exercises.map((exercise: any) => exercise.supersetId)).toEqual(["pair", "pair"]);
  expect(copied.exercises[0].sets).toEqual(exercises[0].sets);
  expect(copied.exercises[0].notes).toBe(owner === "alice" ? "Private press note" : undefined);
  expect(copied.notes).toBe(owner === "alice" ? "Private workout note" : undefined);
});

test("saving an owned history workout as a template retains group relationships and notes", async () => {
  const exercises = ["a", "b"].map((id) => makeExercise({ id, supersetId: "pair", notes: "Keep note" }));
  client.setQueryData(['workout', 'w1', { params: { sessionId: 'w1' } }], {
    uid: "alice", sessionId: "w1", name: "Paired Workout", workoutType: "strength", duration: 60, exercises,
  });
  mockSaveTemplate.mockResolvedValue({ id: "t1" });
  const view = renderCard();
  fireEvent.press(view.getByText("Save As Template"));
  await act(async () => view.UNSAFE_getByType(WorkoutNameSheet).props.onSave("My Pair"));
  expect(mockSaveTemplate).toHaveBeenCalledWith(expect.objectContaining({ name: "My Pair", exercises }));
});

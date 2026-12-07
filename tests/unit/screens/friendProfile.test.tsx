import { FriendshipGate } from '@/app/(protected)/(tabs)/(feed)/(friendProfile)/[id]';
import { subscribeToFriendshipStatus } from '@/services/social-service';
import { act, cleanup, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

let mockUid = 'viewer';
let mockId = 'friend';
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: mockId }),
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock('@/stores/user-store', () => ({ useUserStore: () => ({ user: { uid: mockUid } }) }));
jest.mock('@/services/social-service', () => ({ subscribeToFriendshipStatus: jest.fn() }));
jest.mock('@/services/user-service', () => ({}));
jest.mock('@/hooks/social/useBlockedUsers', () => ({}));
jest.mock('@/hooks/workouts/useUserWorkoutsInfinite', () => ({}));
jest.mock('@/components/profile/AccountabilitySummaryWidget', () => () => null);
jest.mock('@/components/profile/ThisWeekWidget', () => () => null);
jest.mock('@/components/ui/Avatar', () => () => null);
jest.mock('@/components/ui/AvatarPreviewModal', () => () => null);
jest.mock('@/components/ui/DropdownMenu', () => () => null);
jest.mock('@/components/workout/workoutHistory/WorkoutHistoryCard', () => () => null);
jest.mock('@expo/vector-icons', () => ({ FontAwesome5: () => null, FontAwesome6: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));

const unsubscribe = jest.fn();
const mounted = jest.fn();
function PrivateProfile() {
  mounted();
  return <Text>Private profile content</Text>;
}
const show = () => render(<FriendshipGate><PrivateProfile /></FriendshipGate>);
const notify = (status: 'checking' | 'friends' | 'unavailable') => act(() => {
  jest.mocked(subscribeToFriendshipStatus).mock.calls.at(-1)![2](status);
});
beforeEach(() => {
  jest.clearAllMocks();
  mockUid = 'viewer'; mockId = 'friend';
  jest.mocked(subscribeToFriendshipStatus).mockReturnValue(unsubscribe);
});
afterEach(cleanup);

test('does not mount profile queries before friendship is confirmed', () => {
  show();
  notify('checking'); // A cached positive friendship is not confirmation.
  expect(mounted).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Checking friendship')).toBeTruthy();
  notify('friends');
  expect(screen.getByText('Private profile content')).toBeTruthy();
});

test('former friends cannot view profile content', () => {
  show(); notify('unavailable');
  expect(mounted).not.toHaveBeenCalled();
  expect(screen.getByText('Profile unavailable—you’re no longer friends.')).toBeTruthy();
});

test('removal while viewing immediately unmounts private content', () => {
  show(); notify('friends'); notify('unavailable');
  expect(screen.queryByText('Private profile content')).toBeNull();
});

test('subscription errors fail closed', () => {
  show(); notify('friends');
  act(() => jest.mocked(subscribeToFriendshipStatus).mock.calls[0][3]());
  expect(screen.queryByText('Private profile content')).toBeNull();
  expect(screen.getByText(/Unable to verify friendship/)).toBeTruthy();
});

test('changing accounts hides content and ignores the old listener', () => {
  const view = show(); notify('friends');
  const oldListener = jest.mocked(subscribeToFriendshipStatus).mock.calls[0][2];
  mockUid = 'other';
  view.rerender(<FriendshipGate><PrivateProfile /></FriendshipGate>);
  act(() => oldListener('friends'));
  expect(unsubscribe).toHaveBeenCalled();
  expect(screen.queryByText('Private profile content')).toBeNull();
  notify('friends');
  expect(screen.getByText('Private profile content')).toBeTruthy();
});

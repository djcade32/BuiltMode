import CreatedExercises from '@/app/(protected)/(tabs)/(profile)/createdExercises';
import { useCustomExercises } from '@/hooks/workouts/useCustomExercises';
import { CustomExercise } from '@/packages/shared/src/schemas/custom-exercise';
import { deleteCustomExercise, getCustomExercises, saveCustomExercise } from '@/services/custom-exercise-service';
import { useUserStore } from '@/stores/user-store';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Text } from 'react-native';

jest.mock('@/services/custom-exercise-service', () => ({ getCustomExercises: jest.fn(), deleteCustomExercise: jest.fn(), saveCustomExercise: jest.fn() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }) }));
const saved: CustomExercise = { id: 'a'.repeat(64), name: 'Custom Carry', type: 'conditioning', metricType: 'distance' };
let client: QueryClient;
let library: CustomExercise[];
function PickerObserver() {
  const data = useCustomExercises('owner', true);
  return <Text>{`Picker: ${data.exercises.map(exercise => exercise.name).join(', ')}`}</Text>;
}
const show = () => render(<QueryClientProvider client={client}><CreatedExercises /><PickerObserver /></QueryClientProvider>);
const confirm = () => {
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)![2]!;
  act(() => buttons.find(button => button.text === 'Delete')!.onPress!());
};
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  useUserStore.setState({ user: { uid: 'owner' } as any });
  library = [saved];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: 0 } } });
  jest.mocked(getCustomExercises).mockImplementation(async uid => uid === 'owner' ? library : []);
  jest.mocked(deleteCustomExercise).mockImplementation(async id => { library = library.filter(exercise => exercise.id !== id); });
});
afterEach(async () => {
  await waitFor(() => expect(client.isMutating()).toBe(0));
  cleanup(); client.clear(); jest.restoreAllMocks();
});
test('lists definitions by category and does not delete until confirmed', async () => {
  show();
  await screen.findByText('Custom Carry');
  expect(screen.getByText('CONDITIONING')).toBeTruthy();
  expect(screen.getByText(/^Distance · /)).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Delete Custom Carry, Distance'));
  expect(Alert.alert).toHaveBeenCalledWith('Delete this saved exercise?', expect.stringContaining('Existing workouts and templates won’t change.'), expect.any(Array));
  expect(deleteCustomExercise).not.toHaveBeenCalled();
  const cancel = jest.mocked(Alert.alert).mock.calls[0][2]!.find(button => button.text === 'Cancel')!;
  act(() => cancel.onPress?.());
  expect(deleteCustomExercise).not.toHaveBeenCalled();
});
test('lists recovery exercises', async () => {
  library = [{ ...saved, name: 'Massage Gun', type: 'recovery', metricType: 'completion' }];
  show();
  await screen.findByText('Massage Gun');
  expect(screen.getByText('RECOVERY')).toBeTruthy();
});
test('adds muscles to a saved exercise', async () => {
  jest.mocked(saveCustomExercise).mockImplementation(async input => {
    library = [{ ...saved, ...input }];
    return library[0];
  });
  show();
  fireEvent.press(await screen.findByText('Custom Carry'));
  fireEvent.press(screen.getByRole('checkbox', { name: 'Forearms' }));
  fireEvent.press(screen.getByText('SAVE'));
  await screen.findByText('Distance · Forearms');
  const { id, ...definition } = saved;
  expect(saveCustomExercise).toHaveBeenCalledWith({ ...definition, mainMuscles: ['forearms'] });
});
test('keeps the muscle sheet open when saving fails', async () => {
  jest.mocked(saveCustomExercise).mockRejectedValue(new Error('Offline'));
  show();
  fireEvent.press(await screen.findByText('Custom Carry'));
  fireEvent.press(screen.getByRole('checkbox', { name: 'Forearms' }));
  fireEvent.press(screen.getByText('SAVE'));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Unable to save muscles', expect.any(String)));
  expect(screen.getByRole('checkbox', { name: 'Forearms', checked: true })).toBeTruthy();
});
test('successful deletion updates the list and the picker cache together', async () => {
  show();
  await screen.findByText('Custom Carry');
  fireEvent.press(screen.getByLabelText('Delete Custom Carry, Distance'));
  confirm();
  await waitFor(() => expect(screen.queryByText('Custom Carry')).not.toBeOnTheScreen());
  expect(screen.getByText('Picker: ')).toBeTruthy();
  expect(screen.getByText(/You haven’t created any saved exercises yet/)).toBeTruthy();
  expect(deleteCustomExercise).toHaveBeenCalledWith(saved.id);
});
test('failed deletion retains the item and supports retry', async () => {
  jest.mocked(deleteCustomExercise).mockRejectedValueOnce(new Error('Offline'));
  show();
  await screen.findByText('Custom Carry');
  fireEvent.press(screen.getByLabelText('Delete Custom Carry, Distance'));
  confirm();
  await waitFor(() => expect(Alert.alert).toHaveBeenLastCalledWith('Unable to delete exercise', expect.any(String), expect.any(Array)));
  expect(screen.getByText('Custom Carry')).toBeTruthy();
  const retry = jest.mocked(Alert.alert).mock.calls.at(-1)![2]!.find(button => button.text === 'Retry')!;
  act(() => retry.onPress!());
  await waitFor(() => expect(deleteCustomExercise).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByText('Custom Carry')).not.toBeOnTheScreen());
  expect(deleteCustomExercise).toHaveBeenCalledTimes(2);
});
test('repeated confirmation sends one request and leaves item visible until success', async () => {
  let finish!: () => void;
  jest.mocked(deleteCustomExercise).mockImplementation(() => new Promise(resolve => { finish = () => { library = []; resolve(); }; }));
  show();
  await screen.findByText('Custom Carry');
  fireEvent.press(screen.getByLabelText('Delete Custom Carry, Distance'));
  confirm(); confirm();
  await waitFor(() => expect(deleteCustomExercise).toHaveBeenCalledTimes(1));
  expect(screen.getByText('Custom Carry')).toBeTruthy();
  expect(screen.getByLabelText('Delete Custom Carry, Distance').props.accessibilityState.disabled).toBe(true);
  await act(async () => {
    finish();
    await new Promise(resolve => setTimeout(resolve, 50));
  });
  await waitFor(() => expect(client.getQueryData(['custom-exercises', 'owner'])).toEqual([]));
  await waitFor(() => expect(screen.queryByText('Custom Carry')).not.toBeOnTheScreen());
});
test('stale confirmation after account switch cannot delete for the new account', async () => {
  show();
  await screen.findByText('Custom Carry');
  fireEvent.press(screen.getByLabelText('Delete Custom Carry, Distance'));
  act(() => useUserStore.setState({ user: { uid: 'another-owner' } as any }));
  confirm();
  expect(deleteCustomExercise).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByText('Custom Carry')).not.toBeOnTheScreen());
});
test('failed loading can be retried', async () => {
  jest.mocked(getCustomExercises).mockRejectedValueOnce(new Error('Offline'));
  show();
  await screen.findByText('Unable to load created exercises.');
  fireEvent.press(screen.getByText('Try Again'));
  await screen.findByText('Custom Carry');
});

test('an older in-flight library read cannot restore a deleted exercise', async () => {
  client.setQueryData(['custom-exercises', 'owner'], [saved], { updatedAt: 0 });
  let release!: (data: CustomExercise[]) => void;
  jest.mocked(getCustomExercises).mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
  show();
  await screen.findByText('Custom Carry');
  fireEvent.press(screen.getByLabelText('Delete Custom Carry, Distance'));
  confirm();
  await waitFor(() => expect(client.getQueryData(['custom-exercises', 'owner'])).toEqual([]));
  await act(async () => release([saved]));
  expect(client.getQueryData(['custom-exercises', 'owner'])).toEqual([]);
  await waitFor(() => expect(screen.queryByText('Custom Carry')).not.toBeOnTheScreen());
});

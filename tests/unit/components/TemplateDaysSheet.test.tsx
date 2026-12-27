import TemplateDaysSheet from "@/components/workout/TemplateDaysSheet";
import { getScheduledTemplates, setTemplateDays } from "@/services/template-service";
import { useUserStore } from "@/stores/user-store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";

jest.mock("@/services/template-service", () => ({ getScheduledTemplates: jest.fn(), setTemplateDays: jest.fn() }));
jest.mock("@/hooks/user/useWorkoutActivity", () => ({ useWorkoutActivity: jest.fn() }));

const pushDay = { id: "push", uid: "u1", name: "Push Day", exercises: [], weekdays: [1, 4] } as any;
const pullDay = { ...pushDay, id: "pull", name: "Pull Day", weekdays: [2] };
const onClose = jest.fn();
let queryClient: QueryClient;

const renderSheet = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <TemplateDaysSheet template={pushDay} onClose={onClose} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  useUserStore.setState({ user: { uid: "u1" } as any });
  jest.mocked(getScheduledTemplates).mockResolvedValue([pushDay, pullDay]);
  jest.mocked(setTemplateDays).mockResolvedValue();
});
afterEach(() => queryClient.clear());

test("warns that a day moves from another template, then saves, refreshes and closes", async () => {
  const refresh = jest.spyOn(queryClient, "invalidateQueries");
  renderSheet();
  expect(await screen.findByText("Pull Day")).toBeTruthy();

  fireEvent.press(screen.getByText("Tuesday"));
  expect(screen.getByText("Moves from Pull Day")).toBeTruthy();
  fireEvent.press(screen.getByText("Thursday"));
  expect(setTemplateDays).not.toHaveBeenCalled();

  fireEvent.press(screen.getByText("SAVE DAYS"));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(setTemplateDays).toHaveBeenCalledWith({ id: "push", weekdays: [1, 2] });
  expect(refresh).toHaveBeenCalledWith({ queryKey: ["templates", "u1"] });
});

test("stays open with the choices kept when saving fails", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.mocked(setTemplateDays).mockRejectedValue(new Error("offline"));
  renderSheet();
  fireEvent.press(await screen.findByText("Friday"));
  fireEvent.press(screen.getByText("SAVE DAYS"));

  await waitFor(() => expect(alert).toHaveBeenCalled());
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Friday")).toBeChecked();
});

test("does not offer days until it knows which ones are taken", async () => {
  jest.mocked(getScheduledTemplates).mockRejectedValue(new Error("offline"));
  renderSheet();
  expect(screen.queryByText("SAVE DAYS")).toBeNull();
  expect(await screen.findByText("Unable to load your days. Close this and try again.")).toBeTruthy();
  expect(screen.queryByText("Monday")).toBeNull();
});

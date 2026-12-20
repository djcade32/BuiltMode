import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import CrewDetailsTabs from "@/components/crews/CrewDetailsTabs";

jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));

test("marks the selected tab and reports a tap on the other one", () => {
  const onSelect = jest.fn();
  render(<CrewDetailsTabs selected="overview" onSelect={onSelect} />);
  expect(screen.getByRole("tab", { name: "Overview" }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByRole("tab", { name: "Feed" }).props.accessibilityState).toMatchObject({ selected: false });
  fireEvent.press(screen.getByRole("tab", { name: "Feed" }));
  expect(onSelect).toHaveBeenCalledWith("feed");
});

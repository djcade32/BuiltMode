import Input from "@/components/ui/Input";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

test("a clearable input shows the clear button only while it has text", () => {
  const onChangeText = jest.fn();
  const view = render(<Input clearable value="" onChangeText={onChangeText} placeholder="Search" />);
  expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();

  view.rerender(<Input clearable value="bench" onChangeText={onChangeText} placeholder="Search" />);
  fireEvent.press(screen.getByRole("button", { name: "Clear search" }));
  // Same as deleting the text by hand, so each screen's own handling still runs.
  expect(onChangeText).toHaveBeenCalledWith("");
});

test("inputs without clearable never show the button", () => {
  render(<Input value="bench" onChangeText={jest.fn()} placeholder="Search" />);
  expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
});

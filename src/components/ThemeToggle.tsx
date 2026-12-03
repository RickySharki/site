import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control";
import type { ThemeMode } from "../state/theme";

export interface ThemeToggleProps {
  theme: ThemeMode;
  onSelect: (mode: ThemeMode) => void;
}

export function ThemeToggle(props: ThemeToggleProps) {
  return (
    <SegmentedControl<ThemeMode>
      class="theme-toggle"
      aria-label="Color theme"
      value={props.theme}
      onValueChange={(next) => {
        if (next === "light" || next === "dark") {
          props.onSelect(next);
        }
      }}
    >
      <SegmentedControlIndicator class="theme-toggle-indicator" />
      <SegmentedControlItem class="theme-toggle-item" value="light">
        Paper
      </SegmentedControlItem>
      <SegmentedControlItem class="theme-toggle-item" value="dark">
        Ink
      </SegmentedControlItem>
    </SegmentedControl>
  );
}

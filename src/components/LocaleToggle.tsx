import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control";
import type { Locale } from "../state/locale";

export interface LocaleToggleProps {
  locale: Locale;
  ariaLabel: string;
  onSelect: (locale: Locale) => void;
}

export function LocaleToggle(props: LocaleToggleProps) {
  return (
    <SegmentedControl<Locale>
      class="locale-toggle"
      aria-label={props.ariaLabel}
      value={props.locale}
      onValueChange={(next) => {
        if (next === "en" || next === "zh") {
          props.onSelect(next);
        }
      }}
    >
      <SegmentedControlIndicator class="locale-toggle-indicator" />
      <SegmentedControlItem class="locale-toggle-item" value="en">
        EN
      </SegmentedControlItem>
      <SegmentedControlItem class="locale-toggle-item" value="zh">
        中文
      </SegmentedControlItem>
    </SegmentedControl>
  );
}

import { createSignal, onSettled } from "solid-js";

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Taipei",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatTaipeiTime(): string {
  try {
    return `Taipei · ${formatter.format(new Date())}`;
  } catch {
    return "UTC+8";
  }
}

export function TaipeiClock() {
  const [label, setLabel] = createSignal(formatTaipeiTime());

  onSettled(() => {
    const update = () => setLabel(formatTaipeiTime());
    update();

    let intervalId: number | null = null;
    const msUntilNextMinute = 60_000 - (Date.now() % 60_000);
    const timeoutId = window.setTimeout(() => {
      update();
      intervalId = window.setInterval(update, 60_000);
    }, msUntilNextMinute);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  });

  return <span id="clockReadout">{label()}</span>;
}

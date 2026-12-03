import { For } from "solid-js";
import { focusItems, noteItems } from "./data/content";
import { createThemeState } from "./state/theme";
import { ThemeToggle } from "./components/ThemeToggle";
import { ContourField } from "./components/ContourField";
import { NotesAccordion } from "./components/NotesAccordion";
import { TaipeiClock } from "./components/TaipeiClock";

export function App() {
  const { theme, selectTheme } = createThemeState();

  return (
    <>
      <a class="skip-link" href="#main-content">
        Skip to content
      </a>

      <header class="topbar">
        <a class="wordmark" href="#top">
          Ricky
        </a>
        <div class="topbar-right">
          <nav aria-label="Primary">
            <ul class="nav">
              <li>
                <a href="#focus">Focus</a>
              </li>
              <li>
                <a href="#notes">Notes</a>
              </li>
              <li class="nav-hide-sm">
                <a href="https://github.com/RickySharki" target="_blank" rel="noreferrer">
                  GitHub
                </a>
              </li>
            </ul>
          </nav>
          <ThemeToggle theme={theme()} onSelect={selectTheme} />
        </div>
      </header>

      <main id="main-content">
        <section class="column intro" id="top">
          <h1>Autonomous software that stays dependable long after the first demo.</h1>
          <div>
            <p>
              I am a systems-minded full-stack engineer working mostly in TypeScript. My work lives
              where <em>typed agent runtimes</em>, durable state, and quiet interfaces meet.
            </p>
            <p>
              I care about software that feels calm on day two hundred: explicit contracts instead
              of guesswork, observable execution instead of black boxes, and local-first speed over
              ornamental layers.
            </p>
          </div>
        </section>

        <ContourField theme={theme()} />

        <section class="column block" id="focus" aria-labelledby="focusHeading">
          <h2 id="focusHeading">Current focus</h2>
          <div class="focus-list">
            <For each={focusItems}>
              {(item) => (
                <div class="focus-item">
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              )}
            </For>
          </div>
        </section>

        <section class="column block" id="notes" aria-labelledby="notesHeading">
          <h2 id="notesHeading">Notes</h2>
          <NotesAccordion items={noteItems} />
        </section>
      </main>

      <footer class="colophon">
        <div class="colophon-links">
          <a href="https://github.com/RickySharki" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </div>
        <TaipeiClock />
      </footer>
    </>
  );
}

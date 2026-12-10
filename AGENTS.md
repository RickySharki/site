# Project Rules (`site`)

## 1. Deployment Authorization & Boundaries

- **Standing authorization (granted by Ricky on 2026-12-03)**: For this repository's `main` branch and its configured static-site deployment target (`.github/workflows/deploy.yml`), once `npm run typecheck`, `npm run build`, and independent code review pass, commit, push `main`, let CI deploy, and verify the live response directly without asking for per-deploy confirmation.
- **Strict boundaries**: This authorization applies only to this static site repository and its existing deployment workflow. It does **not** extend to other repositories, shared host services, databases, secrets/keys, Nginx/server permission changes, or infrastructure outside this workflow.

## 2. Lean CI & Verification

- Keep CI fast and lean (`npm ci`, `npm run typecheck`, `npm run build`, atomic release publish, and HTTP 200 health check).
- Avoid adding excessive or redundant test suites and boilerplate CI jobs.

## 3. Visual, Content & Technical Conventions

- **Stack**: React 19, TanStack Router, Liquid Glass UI (`@ui-sdk/react`, MIT-licensed WebGL2 engine from `bilalgursen/liquid-glass`), Tailwind CSS v4, Vite, and TypeScript.
- **Visual style**: GTA 6 **Vice Dusk** theme. Do not add contour, bar, or decorative `<canvas>` line effects. Keep the portrait avatar tightly cropped without excess empty margin.
- **Localization**: Support both English (`en`) and Simplified Chinese (`zh-CN`), automatically detected from browser language preferences (`navigator.languages`) with manual switching and persistence.
- **Copy & identity**:
  - Do not display Taipei clock/time.
  - Use **Harness Engineer** (do not use `Agent Runtime Engineer`).
  - Keep Specific AI role descriptions strictly aligned with public facts (`https://specific-ai.com`) and do not list repository names in visible site copy.
  - Preserve the expandable `Tech Shelf` / `技术货架` section for future technical items.

## 4. Public Repository Security Redlines

- This repository is **public**. Never commit credentials, SSH keys, tokens, `.env` files, private IPs/hostnames, internal project codenames, internal vendor/channel details, or confidential client/company material.
- Always commit using the repository-local public GitHub identity (`Ricky <131571510+RickySharki@users.noreply.github.com>`).

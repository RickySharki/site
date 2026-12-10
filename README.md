# Ricky

Personal website built with React 19, TanStack Router, Liquid Glass UI (`@ui-sdk/react`, WebGL2 engine from `bilalgursen/liquid-glass`), Tailwind CSS v4, Vite, and TypeScript in a GTA 6 Vice Dusk theme, with automatic browser locale detection and manual English / Chinese switching.

## Requirements

- Node.js `>=22.12.0`
- npm

## Development

```bash
npm ci
npm run dev
```

## Verification and build

```bash
npm run typecheck
npm run build
npm run preview
```

## Agent retrieval (`llms.txt`)

`vite build` generates plain-text Markdown retrieval files directly from `src/data/content.ts` so agent-facing summaries stay in sync with the UI:

- `/llms.txt`: concise `llmstxt.org` index
- `/llms-full.txt`: single-file English and Chinese reference
- `/llms/platform.txt`, `/llms/images.txt`, `/llms/tech.txt`: topic-focused documents

## Deployment / CI/CD

A push to `main` or a manual run of **Deploy site** builds the site with Node.js 24 and publishes it over SSH. Configure these GitHub Actions repository secrets.

| Secret | Value |
| --- | --- |
| `DEPLOY_HOST` | Required. SSH hostname or address. |
| `DEPLOY_USER` | Required. SSH account with write access to the site directory. |
| `DEPLOY_SSH_KEY` | Required. Private key for that account, usable without a passphrase prompt. |
| `DEPLOY_KNOWN_HOSTS` | Required. Verified `known_hosts` entry for the host and port. |
| `DEPLOY_PORT` | Optional. SSH port, defaults to `22`. |
| `DEPLOY_PATH` | Optional. Absolute site directory, defaults to `/var/www/site`. |
| `DEPLOY_HEALTHCHECK_URL` | Optional. URL that must return HTTP 200 within 10 seconds after publication. |

Prepare the site directory on Ubuntu with rsync 3.2.3 or newer and grant Nginx read and directory traversal access. Enable `deploy/nginx-site.conf` in place of the default site and adjust its `root` if you set `DEPLOY_PATH`.

Each completed upload becomes `/var/www/site/releases/<commit-sha>`. Hashed bundles are hardlinked into `/var/www/site/shared/assets` before switching `/var/www/site/current` so visitors holding the previous `index.html` continue loading older chunks during a deploy. The workflow keeps the five most recently activated releases and prunes unreferenced shared assets. A failed health check marks the run as failed and leaves the published release active.

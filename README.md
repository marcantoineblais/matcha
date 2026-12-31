This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

Start the services (Jackett, qBittorrent, FlareSolverr behind the VPN) with Docker, then run the app locally:

```bash
cp .env.example .env
# Edit .env: set JWT_SIGN_TOKEN, JACKETT_API_KEY (from Jackett UI after first start)
docker compose -f docker-compose.dev.yml up -d
pnpm install
pnpm dev
```

`pnpm dev` uses [Turborepo](https://turborepo.com) to start everything in parallel:

| Task         | Command                              | Default URL           |
| ------------ | ------------------------------------ | --------------------- |
| `dev:web`    | `next dev`                           | http://localhost:3000 |
| `dev:socket` | `tsx watch servers/socket-server.ts` | ws://localhost:3001   |
| `dev:files`  | `tsx watch servers/file-server.ts`   | http://localhost:3002 |

The socket and file servers restart automatically when their code changes. Each task can also be run on its own, e.g. `pnpm dev:web`. Ports come from `PORT`, `SOCKET_SERVER_PORT` and `FILE_SERVER_PORT`; when running locally they must be different from each other.

- **Jackett:** http://localhost:9117 — add indexers, copy API key into `.env`
- **qBittorrent:** http://localhost:8080 — set Default save path to `/downloads` in Options

Download and library folders are set in the app's **Settings** page (the gear at the top right).

### Data

Everything Matcha remembers (account, trackers, settings, notification devices) is in one SQLite database at `DATABASE_PATH` (default: `/data/matcha.db`). It uses the SQLite built into Node.js, so there is nothing to install or run next to it (Node 24, as in the Docker image).

The JSON files from earlier versions are imported once, on first start, and left in place: `credentials.json` (`AUTH_DATA_PATH`), `shows.json` (`SHOWS_DATA_PATH`) and `config.json` (with `DOWNLOAD_PATHS`, `LIBRARIES_JSON` and `VIDEOS_EXT` taking over from it when set). They are ignored afterwards. `example.config.json` shows the format of the last one.

### New episodes

Matcha searches Jackett in the background for the next episode of each tracker: the one after the last episode in the library. When it is out, Matcha also looks for the following ones until it finds none. The interval is set in **Settings** (every hour by default). The episodes found appear under **To check** on the Trackers page, and the number on the Trackers tab is how many shows have some. They stay there until they reach the library, are downloaded from the Trackers page, or are dismissed; Matcha then waits for the following one.

To get a notification as well (one per show, and none for further episodes while some are still waiting), open **Settings** on each device and turn them on. This needs HTTPS, and on iPhone and iPad (iOS 16.4 or later) Matcha has to be on the home screen.

### Authentication

On first visit, the app redirects to `/setup` to create your account (username + password). They are stored in the database with a bcrypt-hashed password.

`JWT_SIGN_TOKEN` (or `COOKIE_SIGN_TOKEN`) is required for session cookies. UI preferences (sorting, download filters) are kept per browser in the `matcha-prefs` cookie.

Forgot the password? This removes the account, so the next visit asks for a new one:

```bash
docker exec matcha node -e "new (require('node:sqlite').DatabaseSync)('/data/matcha.db').exec('DELETE FROM users')"
```

### qBittorrent (Docker)

When using the optional qBittorrent service, completed downloads are written to the same path the app uses for transfers (`/mnt/downloads` on the host). Incomplete torrents use the default `downloads/temp` subfolder. After first start:

1. Open the qBittorrent Web UI (port 8080).
2. Go to **Tools → Options → Downloads** and set **Default Save Path** to `/downloads`.

Completed files will then appear under `/mnt/downloads` and show up in the app.

### Jackett (Docker)

The optional Jackett service provides torrent search via the Torrents page. It proxies multiple indexers (1337x, Torlock, etc.) through one API. After first start:

1. Open the Jackett Web UI (port 9117).
2. Add indexers (e.g. **Add indexer** → choose one, configure if needed).
3. Copy your **API key** from the top-right of the Jackett UI and set `JACKETT_API_KEY` in your env (and `JACKETT_URL=http://jackett:9117` when using Docker).

Then use the **Torrents** page: enter a title and click Search to query all configured indexers.

## Tests

`pnpm test` runs the tests in `tests/`. They use a temporary database and a stand-in for Jackett.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy

Matcha runs as a Portainer git stack from `docker-compose.yml`, which follows the `deploy` branch. There are no versions to bump: on every push to `main`, CI (`.github/workflows/build-and-release.yml`) runs lint, pushes `ghcr.io/marcantoineblais/matcha` tagged with the commit SHA and `latest`, then force-pushes `deploy` with the compose file pinned to that SHA. Portainer polls `deploy` and recreates only the Matcha containers, since the other images don't change. Pushes to `staging` do the same with the `staging` tag and the `deploy-staging` branch.

Don't commit to `deploy` or `deploy-staging`: CI overwrites them on every release.

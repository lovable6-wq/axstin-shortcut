# AXSTIN SHORTCUT — Railway deployment checklist

- Deploy the repository using the Dockerfile builder.
- Attach a persistent Volume mounted at `/data`.
- Set `STORAGE_PATH=/data/downloads`.
- Set `BASE_URL` to the public HTTPS domain.
- Configure `ALLOWED_DOMAINS` narrowly for the public sources you intentionally support.
- Start with `BROWSER_CONCURRENCY=1` and monitor Railway memory/CPU before increasing it.
- Set `MAX_FILE_SIZE_MB`, `MAX_STORAGE_SIZE_MB`, `RATE_LIMIT_MAX`, and timeouts for the selected Railway plan.
- Confirm `/api/health` reports `ok: true` and `browser.state: ready`.
- Test public AFTVnews and MediaFire URLs that are authorized and currently downloadable.
- Test manual deletion and TTL cleanup using a short TTL in a separate staging deployment.

## Reliability notes

No application can guarantee zero crashes. This service uses a single browser instance, one browser task at a time by default, fresh contexts per task, timeouts, browser disconnection recovery, graceful SIGTERM/SIGINT handling, a persistent volume, startup cleanup, and a liveness healthcheck. Monitor memory and logs in Railway. Do not raise browser concurrency without testing the actual memory limit.

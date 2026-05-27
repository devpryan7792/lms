# 🎓 LMS Stack — Quick Reference

## 📁 Folder structure
```
lms/
├── docker-compose.yml
├── .env                        ← copy from .env.example and fill in
├── Caddyfile                   ← edit freely, Caddy auto-reloads
├── apps/
│   ├── frontend/               ← Next.js (hot reload via bind mount)
│   └── backend/                ← Hono (hot reload via bind mount)
├── init-db/                    ← SQL files to seed multiple Postgres DBs
├── observability/
│   ├── prometheus.yml
│   ├── loki-config.yml
│   ├── promtail-config.yml
│   └── grafana/provisioning/
└── crowdsec/
    └── acquis.yaml
```

---

## 🚀 Bring up phases in order

```bash
# Phase 1 — Data layer (start here always)
docker compose --profile data up -d
docker compose --profile data ps       # verify all healthy

# Phase 2 — Edge + Auth
docker compose --profile edge up -d

# Phase 3 — App (Next.js + Hono with hot reload)
docker compose --profile app up -d
docker compose logs -f frontend        # watch hot reload

# Phase 4 — Async (Soketi, Temporal, BullMQ)
docker compose --profile async up -d

# Phase 5 — Notifications (Novu, Postal)
docker compose --profile notify up -d

# Phase 6 — Product (PostHog, Unleash, Typesense, Directus, Imgproxy)
docker compose --profile product up -d

# Phase 7 — Observability (Grafana, Prometheus, Loki, Uptime Kuma, GlitchTip)
docker compose --profile observe up -d

# Phase 8 — Payments + Security (Lago, CrowdSec, Infisical)
docker compose --profile payments up -d
```

---

## 🔥 Hot reload — how it works

Frontend and backend use **bind mounts** — your local code folder is mounted directly into the container. Save a file → Next.js/nodemon picks it up instantly. Zero rebuild needed.

```bash
# If you add a new npm package you DO need to rebuild
docker compose --profile app build frontend
docker compose --profile app up -d frontend
```

---

## 🛠️ Useful commands

```bash
# Tail logs for any service
docker compose logs -f backend
docker compose logs -f postgres

# Restart a single service without touching others
docker compose restart backend

# Shell into a container
docker compose exec postgres psql -U lms -d lms
docker compose exec redis valkey-cli

# Stop everything
docker compose down

# Stop + wipe all volumes (nuclear option — loses all data)
docker compose down -v
```

---

## 🌐 Local service URLs (after Caddy is up)

| Service | URL |
|---|---|
| 🎓 LMS Frontend | http://localhost |
| 🔌 Backend API | http://api.localhost |
| 🔐 Authentik | http://auth.localhost |
| 🪣 MinIO Console | http://minio.localhost |
| ⏱️ Temporal UI | http://temporal.localhost |
| 📝 Directus CMS | http://cms.localhost |
| 📊 PostHog | http://analytics.localhost |
| 📈 Grafana | http://grafana.localhost |
| 🐻 Uptime Kuma | http://uptime.localhost |
| 🐛 GlitchTip | http://errors.localhost |
| 🔔 Novu | http://notifications.localhost |
| 🚩 Unleash | http://flags.localhost |
| 💳 Lago | http://billing.localhost |
| 🔑 Infisical | http://secrets.localhost |

> Add these to `/etc/hosts` if `.localhost` doesn't resolve automatically on Arch:
> ```
> 127.0.0.1 api.localhost auth.localhost minio.localhost temporal.localhost
> 127.0.0.1 cms.localhost analytics.localhost grafana.localhost uptime.localhost
> 127.0.0.1 errors.localhost notifications.localhost flags.localhost billing.localhost secrets.localhost
> ```

---

## 🔑 Generate secrets

```bash
# For any secret key field
openssl rand -hex 32
```

---

## 📦 Init multiple Postgres databases

Create `init-db/init.sql`:
```sql
CREATE DATABASE authentik;
CREATE DATABASE directus;
CREATE DATABASE posthog;
CREATE DATABASE unleash;
CREATE DATABASE glitchtip;
CREATE DATABASE lago;
CREATE DATABASE infisical;
```
This runs automatically on first `docker compose up`.
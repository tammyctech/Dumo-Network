# VoteWatch Trending deployment

The Trending page is available at `/trending`.

## Backend environment

- `X_BEARER_TOKEN`: X API v2 bearer token. Without it, the X panel explicitly reports that live X data is not configured; no synthetic trends are shown.
- `VOTEWATCH_VIDEO_DIR`: writable persistent directory for uploaded reel files. On Render, attach a persistent disk mounted at `/var/data` and set this to `/var/data/trending`.

The upload API accepts authenticated VoteWatch accounts only (agents and administrators), MP4/WebM/MOV files up to 100 MB, and valid Rivers State polling-unit locations. Public display uses a stable generated `Observer_XXXX` alias and never returns the account name, email, phone number or uploader ID.

## Database

Run the normal Alembic deployment migration to upgrade to head. The migration adds `trending_videos`. The API health check reports migration-required until this table exists.

## Important deployment note

The video directory must be persistent. If `VOTEWATCH_VIDEO_DIR` points to the container's temporary filesystem, uploaded videos can disappear on a redeploy or restart. X conversation data requires an X API plan with access to recent search.

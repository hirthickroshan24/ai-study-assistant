# Deployment

Render (backend) and Vercel (frontend), both on free plans, using the existing MongoDB Atlas database.
Type secrets only into the hosting dashboards or your own terminal. Never commit them.

## 1. Back up the database first

Free Atlas clusters have no dependable automatic backups.

1. Find your database name: run `npm start` in `server/` and read the line `MongoDB connected: ..., database "NAME"`.
2. Install the free [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools). Check with `mongodump --version`.
3. In Atlas, open your cluster > Connect, and copy the host part of the connection string (after the `@`).
4. Run this outside the project folder, with your own user, host and database name. Leave the password out: you will be asked for it.

       mongodump --uri="mongodb+srv://USER@HOST/NAME?authSource=admin" --out="$HOME/ai-study-backup"

5. Check the output. Each collection shows `done dumping ... (N documents)`. Compare the counts for
   `users`, `decks`, `notes` and `studymaterials` with Atlas > Browse Collections.

The folder holds your private data. Keep it out of Git and do not share it.

Restore (only if something goes wrong): `mongorestore --uri="mongodb+srv://USER@HOST/?authSource=admin" "$HOME/ai-study-backup"`.
This adds back missing documents and does not overwrite existing ones. Do not use `--drop` without being sure.

## 2. Backend on Render

New > Web Service > connect the GitHub repository.

| Setting | Value |
| --- | --- |
| Branch | `redesign/ui-overhaul` |
| Root Directory | `server` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Instance Type | Free |
| Health Check Path | `/api/health` |
| Auto-Deploy (in Settings) | Off |

Environment variables:

| Name | Value |
| --- | --- |
| `NODE_VERSION` | `22` |
| `MONGODB_URI` | Same string as your local `.env`, including the database name |
| `JWT_SECRET` | A new random value: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `GEMINI_API_KEY` | Your key |
| `INVITE_CODE` | Your own code, at least 8 characters. Make it hard to guess |
| `CLIENT_ORIGIN` | `https://example.invalid` for now; replaced in step 4 |
| `TRUST_PROXY` | `1` for now; checked in step 5 |
| `PROXY_DEBUG` | `true` for now; removed in step 5 |

Copy `GEMINI_MODEL` too if your local `.env` sets a different one. `NODE_ENV=production` is set by Render.

**Atlas access:** in Render open the service > Connect > Outbound and copy the IP ranges.
Add each one in Atlas > Network Access. Keep your own computer's entry.

**Check:** `https://YOUR-API.onrender.com/api/health/ready` shows `{"status":"ready"}`, and the log shows the
same database name as in step 1.

## 3. Frontend on Vercel

Add New > Project > import the same repository.

| Setting | Value |
| --- | --- |
| Root Directory | `client` |
| Framework Preset | Vite |
| Environment variable `VITE_API_URL` | `https://YOUR-API.onrender.com` (no `/api`) |

Vercel first builds `main`, which is the old version. Straight after:

1. Project Settings > Environments > Production > Branch Tracking: enter `redesign/ui-overhaul` and save.
2. Deployments > Create Deployment: enter `redesign/ui-overhaul`.

Changing `VITE_API_URL` later needs a new deployment. Every later push to this branch deploys the frontend.

## 4. Connect the two

In Render set `CLIENT_ORIGIN` to your Vercel production address, such as `https://your-app.vercel.app`
(no path), then Manual Deploy. Preview addresses are deliberately not allowed.

## 5. Check the proxy setting

This makes the rate limits see each visitor's own address.

1. Open `https://YOUR-API.onrender.com/api/health/ready` and find `Proxy check:` in the Render log.
2. Compare `visitor=` with your public IP address (search "what is my IP"; it may show IPv4 or IPv6).
3. If it differs, raise `TRUST_PROXY` by 1, redeploy and repeat. Stop at the first match:
   a higher number would let visitors fake their address.
4. Delete `PROXY_DEBUG` and redeploy.

## 6. Test the live site

- [ ] Sign in with your existing account; old decks and study material are there
- [ ] Open a saved Detailed Explanation; maths and fonts display
- [ ] Add a note by upload, and generate one summary
- [ ] Sign-up fails with a wrong invite code and works with the right one
- [ ] Refresh on a deck page
- [ ] Try it on your phone
- [ ] The browser console shows no blocked-content (CSP) or CORS errors

The first request after 15 idle minutes takes about a minute while the free server wakes.

## If something goes wrong

Suspend the Render service to stop all live access. Your local setup keeps working with the same database.

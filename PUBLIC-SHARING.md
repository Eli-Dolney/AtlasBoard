# Share Atlas at atlas.elidolney.dev

Your friends only need a browser and an invitation. They do **not** download the repository, install Docker, or host a server. The MacBook hosts everyone's shared projects. Your personal website and other bot tunnels can remain separate.

## 1. Update the MacBook safely

1. On the MacBook, run `scripts/shared/backup.command` in your existing Atlas folder. Copy the resulting backup somewhere safe.
2. Unzip the update into a new folder. Copy its **contents into the existing `atlas-boards` folder**, replacing code files. On macOS choose to merge folders when offered; don't replace/remove the entire existing folder. Keep your existing `.env` file. The update ZIP excludes secrets, backups, and browser data.
3. If Finder makes merging confusing, use Terminal: type `ditto `, drag the unzipped updated `atlas-boards` folder in, type a space, drag your existing `atlas-boards` folder in, then press Return. `ditto` merges the folders and leaves files that aren't in the update, including `.env`.
4. Run `scripts/shared/start.command`. Your existing accounts, shared boards, and project data stay in the same Docker volume. The database upgrade adds lists without clearing existing records. Existing tasks appear under Unsorted.

Do not delete your `.env`, delete Docker volumes, or choose any command containing `down -v` on your real server.

## 2. Create one new Cloudflare tunnel

On your Cloudflare account that manages **elidolney.dev**:

1. Open **Cloudflare One → Networks → Connectors / Tunnels** (the wording may vary slightly).
2. Create a **Cloudflared** tunnel named **Atlas MacBook**.
3. In the connector installation instructions, choose Docker. Copy **only the long token after `--token`** from the displayed command. You do not need to run that Docker command; the Atlas launcher will run the connector on the right network.
4. Add a published application/public hostname:

   | Setting | Value |
   |---|---|
   | Subdomain | `atlas` |
   | Domain | `elidolney.dev` |
   | Path | Leave blank |
   | Service type | `HTTP` |
   | Service URL | `app:8080` |

   The resulting route is **https://atlas.elidolney.dev → http://app:8080**. Here `app` is Atlas's container on the connector's private Docker network. Do not use `localhost:8080` inside the connector container.
5. If that exact `atlas` hostname already has a DNS record, check what it serves before changing it. Your main `elidolney.dev` website does not need changing.

This is a regular named tunnel, not a temporary Quick Tunnel. Quick Tunnels don't support the server-sent events used for live tasks and calendars.

## 3. Start the public connection on the MacBook

1. Double-click **scripts/shared/start-public.command**.
2. Accept **https://atlas.elidolney.dev** when asked for the public address.
3. Paste the connector token into the launcher when prompted. Input is hidden. It is stored in the private `.cloudflared` folder, excluded from Git, Docker build context, and update ZIPs. Don't paste tokens into a chat or commit them.
4. Wait for startup. Confirm the **Atlas MacBook** tunnel is **Healthy** in Cloudflare.
5. Open **https://atlas.elidolney.dev** and sign in with your existing Atlas account. HTTPS session cookies are enabled automatically.

Use the public HTTPS address for shared projects from now on, including on the server Mac. The shared database is unchanged. Localhost and the public address have separate browser cookies and Personal storage; your server account/shared projects are the same, but personal browser data doesn't automatically move between addresses.

Your local server and database stay bound to the Mac; the tunnel supplies the encrypted public connection. You do not need router port forwarding. No changes are made to other Cloudflare tunnels.

If you change your mind before setting up the route, remove `PUBLIC_ORIGIN` from `.env` and restart to return to localhost sign-in. Don't delete the other settings in `.env`.

## 4. Invite your buddy and family

1. Create/open your video-planning project at the public address.
2. Open **Members → Create invitation link**.
3. Send the generated `https://atlas.elidolney.dev/#join=...` link to your buddy. He creates an account and joins only that project.
4. Invite your sister similarly. Once she has an account she can create her own project and invite her husband, keeping their project separate from yours. Alternatively, create their project yourself and manage its invitations.
5. They can use the site normally or choose **Install app** in Chrome/Edge. On an iPhone, open it in Safari and choose **Share → Add to Home Screen**. No GitHub installer is needed.

A link works once and expires after seven days. Don't share one link with several people; generate one for each person. Your personal server username/password should not be shared.

## Sync your own planner between iPhone, PC and Mac

Your personal planner can follow you between devices through this same server. Every device keeps a full copy and works offline; when it is online it merges with the others. The data lives on your MacBook, not with a cloud company. Other accounts on the server cannot see it.

Sign-in belongs to the website address, so **every device uses Atlas at `https://atlas.elidolney.dev`** (not the GitHub Pages copy and not the Mac desktop app).

1. **Start with the device that has your real data.** If that data is in another copy of Atlas (GitHub Pages, the desktop app, localhost), open it there, choose **Settings → Data & Backup → Download / share copy**, then open `https://atlas.elidolney.dev`, choose **Personal**, and restore the copy.
2. Sign in under **Shared projects**, go back to **Personal**, and open **Settings → Data & Backup → Sync between your devices → Through this Atlas server → Turn on**. This device becomes the starting copy.
3. On each other device open the same address, sign in with the same account, and turn sync on the same way. Install it for daily use: **iPhone:** Safari → Share → Add to Home Screen. **PC / Mac:** Chrome or Edge → Install app.

When a device joins, Atlas first saves a safety copy of what is on it. Items that only that device has are added to the rest. Where the device and the server both hold the *same* item, the synced copy is kept.

Good to know:

- The header shows **Synced across devices**, and Settings lists the other devices that are online.
- Sync needs the MacBook awake and connected. If it is off, every device keeps working and catches up later.
- A device stays signed in for 30 days from its last visit, and opening Atlas renews it. If a device left unused for a month says it is signed out, sign in under Shared projects again and syncing resumes; nothing is lost in between.
- **Stop syncing** keeps everything on that device and only disconnects it.
- `scripts/shared/backup.command` now includes everyone's synced planner along with the shared projects.

## Plan videos and life

- **Tasks:** make a list for each video, or lists named Scripts, Filming, Editing, and Publishing. Assign tasks and due dates; use Status columns to see To do, In progress, Blocked, and Done.
- **Calendar:** task deadlines appear alongside events. Choose Upload, Work, Interview, Activity, or Event; assign an event to one member or Everyone, and add a location/meeting link. Month and Agenda views support filtering by person.
- **Family:** lists can represent interviews, applications, house plans, and activities. Add individual work shifts and appointments to the calendar. Repeating schedules and Google/Apple calendar connections are not included in this update.
- **Boards:** existing live boards and checklists remain available for brainstorming and planning.

## Keep it running

Keep the MacBook awake, connected to the internet, and Docker Desktop running. With the lid open and on power, use macOS settings to prevent sleep; `caffeinate -i` is another option while testing. The connector and app are configured to restart with Docker unless explicitly stopped.

`start.command` detects the saved tunnel token and starts both Atlas and the connector. `stop.command` stops both. Backups and password-reset scripts still work.

If the address fails:

- **Tunnel unhealthy:** Docker Desktop and the MacBook must be running; check the connector token.
- **Cloudflare 502:** the route should be `http://app:8080` for this Docker setup, and the Atlas app must be healthy.
- **Sign-in blocked:** make sure `.env` has the exact `PUBLIC_ORIGIN=https://atlas.elidolney.dev`, run `start.command`, and use that address rather than localhost.
- **Everything loads but stops updating:** confirm you created a named tunnel, not a temporary `trycloudflare.com` link.

## GitHub and privacy

It is useful to keep the server source and Docker configuration on GitHub: they let you reproduce or move the installation. Those files do not contain your live data. Keep `.env`, `.cloudflared`, database volumes, and backups private. They are excluded from Git. A friend's browser connects to your running server, not to GitHub Pages; the Pages demo still uses local-only storage.

# Shared Atlas on your MacBook

**Ready to invite someone from another computer?** Follow [Public sharing at atlas.elidolney.dev](PUBLIC-SHARING.md). It includes safe update steps and the new task-list/calendar tools.

## First launch

1. Copy this entire `atlas-boards` folder to the MacBook. Install **Docker Desktop for Intel Mac** on the 2019 MacBook Pro and open it. Docker Desktop must support your installed macOS version.
2. Double-click **scripts → shared → start.command**. The first launch downloads dependencies and builds Atlas; allow a few minutes. If macOS blocks a downloaded script, open Terminal, type `bash `, drag the script into the window, and press Return.
3. Open **http://localhost:8080**, choose **Shared projects**, and enter the setup key printed by the launcher. Choose a username and a password of at least 12 characters.
4. Create a project, then create a board or choose **Copy a personal board**.
5. Open **Members → Create invitation link**. Paste the link into a separate browser or private window and create a second account.

There is no public signup. Each invitation works once and expires after seven days. Existing account holders can sign in before accepting an invitation. Project owners can revoke invitations and remove members. A member can create a separate project and invite their own collaborator.

**This first setup is local to the MacBook.** A localhost invitation cannot be opened on your friend's computer. A domain, HTTPS, and a secure tunnel can be added later without changing project data. Keep the localhost binding until that setup is completed.

The Docker app does not require installing Node.js or PostgreSQL on the Mac.

## Your existing personal planner

Personal stays in the browser's existing local database unless you turn on **Sync between your devices → Through this Atlas server**, which keeps a merged copy for your account on this server so your phone and other computers stay in step (see [Public sharing](PUBLIC-SHARING.md#sync-your-own-planner-between-iphone-pc-and-mac)). Shared content uses separate account/project storage and never enters Personal search or Personal backups. Notes, habits, goals, and other personal tools remain in Personal.

Browser data belongs to a website address. If you used Atlas on GitHub Pages or another local port, export a backup **there**, then restore it in Personal at `http://localhost:8080` to bring those boards to this address. Back up any existing data at the destination first.

Copying a board keeps the original. The preview reports removed private references; only board content and embedded lists are copied. Linked personal tasks, notes, and calendar records are excluded. Shared cards use a simpler layout than the personal canvas; existing node content remains editable as fields. HTML from copied rich notes is displayed as text, never executed. Shared notes do not yet have the personal rich-text toolbar.

Personal data on a device belongs to the browser, not to whoever is signed in to the server. If people share one physical browser profile, use separate browser profiles for private personal planning.

## Two-person test checklist

Use separate browser sessions on the MacBook:

- Create an invitation and join with the second account. Open the same board in both sessions.
- Add ideas, notes, and checklists. Type in both sessions, drag cards, and connect their top/bottom handles. Changes should appear in both.
- Wait for **Saved to server**, reload, and verify the content remains.
- Make independent edits and use **Undo**. Only that session's changes should undo.
- Create a task, assign it to a project member, and give it a due date. Check the other session's Tasks and Calendar.
- Create an event and check it appears in the other calendar. Dates use each browser's local timezone.
- Open the same task for editing in both sessions; save one, then the other. The second session should keep its draft and show the latest version for review instead of silently replacing it.
- Briefly disconnect the browser from the network. Board edits can remain pending on that device; task/event saving pauses. Reconnect and wait for **Saved to server**.
- Create a second project without inviting the other account. It must not appear in their project list.
- Remove the member while they have a board open. Their live connection and project access should end.
- Stop and start Atlas. Confirm saved projects and account access remain.

Don't sign out with unsynced board edits: signing out clears shared recovery copies after closing the editor. Close other Atlas tabs before signing out. A private window's pending changes disappear when that window is closed, so wait for server saving first.

## Running it for an evening

Keep Docker Desktop running, the Mac plugged in, and the lid open. In macOS settings, prevent automatic sleep while on power. Alternatively, open Terminal and run `caffeinate -i` while testing; stop it with Control-C when finished. Closing the lid can still put the Mac to sleep.

After a reboot, open Docker Desktop. The containers are configured to restart automatically unless you explicitly stopped them. Use `start.command` after an intentional stop.

- **Stop:** double-click `scripts/shared/stop.command`. Data stays in the Docker volume.
- **Start/update:** double-click `scripts/shared/start.command`.
- **Logs:** run `docker compose logs --tail=100 app` from the project folder.
- **Port in use:** change `ATLAS_PORT=8080` in `.env`, then start again. Changing the port changes the browser's Personal storage location.

## Backups and recovery

Double-click **scripts/shared/backup.command**. It creates a timestamped database dump in `backups/`. Copy it to another device after each evening's testing or meaningful work. This includes accounts, memberships, invitations, tasks, events, and server-saved boards; it cannot include unsynced browser edits. Personal uses its own in-app export.

To restore, run from Terminal:

```bash
bash scripts/shared/restore.command /full/path/to/atlas-backup.dump
```

The restore script validates the archive, asks you to type RESTORE, makes a rescue backup, stops the app, and restores the database in one transaction. It clears restored sessions so everyone signs in again. It retains current data if restoration fails.

To reset a forgotten password, run **scripts/shared/reset-password.command** and enter the username and new password. Existing sessions are revoked, including live connections within a few seconds.

Keep `.env` and backups private. Do not delete Docker volumes or use `docker compose down -v` on your real deployment: that deletes shared data. Stopping containers is safe.

## Move to the old PC or Oracle later

1. Make a backup and copy it to another device. Don't wipe the PC until you have checked it for files you want to keep.
2. Install a supported Linux distribution and Docker with Compose on the destination. The MacBook does not need wiping.
3. Copy the project folder to the destination. Exclude `node_modules`, `dist`, and `.env`; run `bash scripts/shared/start.command` to create fresh server secrets and build it.
4. Restore the backup using the command above. Existing usernames, password hashes, projects, memberships, and boards transfer together.
5. Stop the old server after confirming the new copy works. Keep only one active server for that database.
6. Configure remote access separately. The provided deployment binds only to localhost; adding internet access also requires the correct public origin and secure cookies over HTTPS.

The images support both Intel/AMD and ARM hosts. This is a small, single-server deployment; backups and operating-system updates are your responsibility.

## Developer checks

```bash
npm ci
npm test
npm run test:server
npm run check:server
npm run lint
npm run build
npm run check:bundle
```

The server tests use an isolated PostgreSQL-compatible engine in memory. For the browser test, start a disposable Docker deployment (never point this test at your personal server):

```bash
POSTGRES_PASSWORD=atlas-test-password \
SETUP_TOKEN=atlas-integration-setup-key-123456789 \
ATLAS_PORT=8088 \
docker compose -p atlas-shared-test up --build -d --wait
npm run test:collaboration
```

The browser test uses installed Google Chrome and creates test-only accounts/projects at `http://localhost:8088`. It covers invitation signup, two-session collaboration, offline convergence, task conflicts, calendar updates, and revocation. The test credentials above are only for this isolated local test.

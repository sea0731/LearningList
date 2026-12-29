# Releasing & installing LearningList

LearningList is a normal Windows app. A **release** is a GitHub Release with the installer
(`LearningList_<version>_x64-setup.exe`) attached. It's built by GitHub Actions
(`.github/workflows/release.yml`) when a version tag is pushed.

## Make a release

1. Everything for the release is merged into `main` and CI is green.
2. Set the new version (it lives in five files; this changes all of them):

   ```sh
   git switch main && git pull
   git switch -c chore/release-0.2.0
   npm run version:set 0.2.0
   git commit -am "chore(release): 0.2.0"
   git push -u origin chore/release-0.2.0
   gh pr create --fill          # merge it once CI is green
   ```

   Skip this step for the first release: the version is already `0.1.0`.

3. Tag the merged `main` and push the tag:

   ```sh
   git switch main && git pull
   git tag v0.2.0
   git push origin v0.2.0
   ```

4. Watch **Actions → Release** (about 15 min). It checks that the tag matches the version in the
   files, runs the tests, builds the installer and publishes the release with it. A tag with a
   `-`, such as `v0.2.0-beta.1`, becomes a *pre-release*.
5. Download the installer from the release page and install it (see below).

**Version numbers**: `MAJOR.MINOR.PATCH`. New features → raise MINOR (`0.2.0`); only fixes →
raise PATCH (`0.2.1`). The roadmap names the releases: `v0.1.0` after Phase 4, `v0.2.0` after the
Claude assistant, `v0.3.0` after HackMD, `v0.4.0` after search.

**Fix a failed release**: delete the tag (`git push --delete origin v0.2.0` and
`git tag -d v0.2.0`), delete the GitHub Release if one was made, fix the problem on `main`, then
tag again.

## Install

- Run `LearningList_<version>_x64-setup.exe`. It installs for your Windows user only (no admin
  needed), to `%LOCALAPPDATA%\LearningList`, and adds LearningList to the Start menu.
- The app isn't code-signed, so Windows SmartScreen may say *"Windows protected your PC"*:
  click **More info → Run anyway**.
- Pin it: Start menu → right-click **LearningList** → **Pin to taskbar**.
- **Updating**: run the newer installer. It replaces the app and keeps your data.

## Where your data is

| What | Where |
|---|---|
| Lessons, videos, notes, settings | `%APPDATA%\com.sea0731.learninglist\learninglist.db` (one SQLite file) |
| Automatic backups (daily, last 7 kept) | `%APPDATA%\com.sea0731.learninglist\backups\`, or the folder chosen in **Settings → Backup** |
| Window size and position | `%APPDATA%\com.sea0731.learninglist\.window-state.json` |
| Before a restore | The replaced database is kept as `learninglist.db.before-restore` |
| Secrets (from Phase 5) | Windows **Credential Manager**, never in the database |

Type `%APPDATA%\com.sea0731.learninglist` in the Explorer address bar to open the folder.

The installer and uninstaller don't touch this folder, so reinstalling keeps everything. The
uninstaller has a checkbox **"Delete the application data"** (off by default): tick it only if you
want to remove all lessons and notes too.

**Moving to a new PC**: in the old app, **Settings → Backup → Back up now**; on the new PC, install
the app, then **Settings → Backup → Restore from file…** and pick that backup.

`npm run tauri dev` uses the same data folder as the installed app.

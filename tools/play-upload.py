#!/usr/bin/env python3
"""Upload the signed AAB to Google Play (Publishing API) — internal / closed / production track.

    pip install --user google-api-python-client google-auth
    python3 tools/play-upload.py                       # ~/Downloads/rehla-ma3-alquran.aab → internal track
    python3 tools/play-upload.py --track alpha         # closed testing (the 12-testers / 14-days track)
    python3 tools/play-upload.py --track production --rollout 0.2
    python3 tools/play-upload.py --notes "قصص جديدة وتحسين السرعة"

Key: a Google Cloud service-account JSON key, kept OUTSIDE the repo at
~/.config/rehla/play-service-account.json (or --key PATH). Never commit or print it.
The app must already exist in Play Console, and the very first AAB must be uploaded there by hand.
"""
import argparse, os, sys
from pathlib import Path

PKG = 'com.mohamedjs.rehla'
ap = argparse.ArgumentParser()
ap.add_argument('--aab', default=str(Path.home() / 'Downloads/rehla-ma3-alquran.aab'))
ap.add_argument('--track', default='internal', choices=['internal', 'alpha', 'beta', 'production'])
ap.add_argument('--key', default=str(Path.home() / '.config/rehla/play-service-account.json'))
ap.add_argument('--notes', default='تحسينات وإصلاحات.')
ap.add_argument('--notes-en', default='Improvements and fixes.')
ap.add_argument('--rollout', type=float, default=1.0, help='production only: fraction of users (0–1)')
ap.add_argument('--draft', action='store_true', help='upload as a draft release (finish it in Play Console)')
a = ap.parse_args()

try:
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
    from googleapiclient.http import MediaFileUpload
except ImportError:
    sys.exit('Missing packages: pip install --user google-api-python-client google-auth')
if not Path(a.key).exists():
    sys.exit(f'No service-account key at {a.key} (see the steps in this file\'s header).')
if not Path(a.aab).exists():
    sys.exit(f'No AAB at {a.aab} — run: bash tools/android-release.sh')

creds = service_account.Credentials.from_service_account_file(a.key, scopes=['https://www.googleapis.com/auth/androidpublisher'])
api = build('androidpublisher', 'v3', credentials=creds, cache_discovery=False).edits()
edit = api.insert(packageName=PKG, body={}).execute()['id']
print(f'uploading {Path(a.aab).name} ({os.path.getsize(a.aab) / 1e6:.1f} MB)…', flush=True)
media = MediaFileUpload(a.aab, mimetype='application/octet-stream', resumable=True, chunksize=8 * 1024 * 1024)
vc = api.bundles().upload(packageName=PKG, editId=edit, media_body=media).execute()['versionCode']
release = {'versionCodes': [str(vc)], 'releaseNotes': [{'language': 'ar', 'text': a.notes}, {'language': 'en-US', 'text': a.notes_en}]}
if a.draft:
    release['status'] = 'draft'
elif a.track == 'production' and a.rollout < 1:
    release.update(status='inProgress', userFraction=a.rollout)
else:
    release['status'] = 'completed'
api.tracks().update(packageName=PKG, editId=edit, track=a.track, body={'track': a.track, 'releases': [release]}).execute()
api.commit(packageName=PKG, editId=edit).execute()
print(f'Done: versionCode {vc} → {a.track} ({release["status"]}). Google reviews it before it goes live.')

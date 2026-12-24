'use strict';
// Interface strings, in Whiteboard's form: WB.t(key, vars) -> the English text with {name} filled in.
// The gallery and cloud sync (js/gallery.js, js/sync.js) come from Whiteboard and ask for their
// strings by key, so both apps say the same things in the same words.
(function () {
  const WB = (window.WB = window.WB || {});
  const EN = {
    untitled: 'Untitled', cancel: 'Cancel', delete: 'Delete', done: 'Done', undo: 'Undo',
    eNewer: 'This scene was made with a newer version.',
    gAddBoards: 'Add boards…', gAllow: 'The gallery folder needs your permission again.', gAllowBtn: 'Allow',
    gBackup: 'Back up…', gBackupChanges: 'Back up changes ({n})…', gBackupNow: 'Back up',
    gBrowserNote: 'Stored inside this browser on this device.', gChange: 'Change folder…', gChoose: 'Choose folder…',
    gCopy: '{t} copy', gDeleteAsk: 'Delete “{t}”? This cannot be undone.',
    gDrop: 'You can also drag a folder here from File Explorer: the gallery is kept in that folder.',
    gDropShort: 'Drag a folder here from File Explorer to keep the gallery there.',
    gDuplicate: 'Duplicate', gEmpty: 'Nothing here yet', gError: 'Could not reach the gallery folder',
    gLocalNote: 'Stored inside this browser. A page opened from a local file is not allowed to use folders; open the app from its web address to keep the gallery in a real folder.',
    gMove: 'Move…', gMoveHere: 'Move here', gMoving: 'Choose where to move “{t}”', gNewFolder: 'New folder', gOpen: 'Open',
    gPickAbort: 'No folder was chosen. If you did choose one and still see this, your browser cancelled the folder dialog by itself: drag the folder from File Explorer onto this window instead.',
    gPrivate: 'Keep it in this browser', gRename: 'Rename', gRestore: 'Restore…', gSaveHere: 'Save here', gSaving: 'Choose where to save “{t}”',
    gSetup: 'Choose where your gallery lives. Browsers do not allow selecting Documents itself: open Documents, create a new folder there (for example “Chemistry Lab gallery”) and select that folder.',
    gShare: 'Share', mGallery: 'Gallery', mStickers: 'Stickers', mParts: 'Parts',
    pBuiltIn: 'Built-in parts', pBuiltInNote: 'Part of the app: always here. Copy one to change it (⋯ → Edit a copy).',
    pEdit: 'Edit', pEditCopy: 'Edit a copy', pExport: 'Save as file…', pFirst: 'Choose where your parts live, then the part is saved there.',
    pImport: 'Import part…', pNew: 'New part', pPlace: 'Place',
    pSetup: 'Choose where your parts live. A folder named “Chemistry Lab parts” is created there. Browsers do not allow selecting Documents itself: open it and choose or create a folder inside.',
    sBuiltIn: 'Built-in stickers', sBuiltInNoSave: 'Stickers can’t be saved into the built-in folder. Pick another folder.',
    sBuiltInNote: 'Part of the app: always here.', sSaving: 'Choose a folder for the sticker',
    sSetup: 'Choose where your stickers live. A folder named “Chemistry Lab stickers” is created there. Browsers do not allow selecting Documents itself: open it and choose or create a folder inside.',
    bBench: 'Glassware', bGas: 'Gases', bCurrent: 'Electricity',
    syncBoardChanged: 'This scene was changed on another device.', syncCancelled: 'Sign-in cancelled.', syncClose: 'Connected. You can close this window.',
    syncConnected: 'Connected to {p}. Syncing your gallery…', syncCopyName: '{t} (other device)', syncDisconnect: 'Disconnect',
    syncDisconnected: 'Disconnected from {p}. Your scenes stay on this device and in {p}.', syncDone: 'Synced {t}',
    syncDrive: 'Connect Google Drive', syncDriveScope: 'Chemistry Lab needs permission to see the files it creates. Tick that box and try again.',
    syncDropbox: 'Connect Dropbox', syncError: 'The last sync failed. It will try again.',
    syncExpired: 'Sync with {p} is paused. Sign in again to continue.', syncJustNow: 'just now', syncLoad: 'Show it',
    syncLocal: 'Sync works in the web version of the app, not in a file opened from disk.',
    syncNote: 'Keeps your gallery and stickers the same on all your devices, through your own Dropbox or Google Drive. Scenes go straight from this browser to your account; no other server sees them.',
    syncNow: 'Sync now', syncOff: 'Off. Connect an account to have the same gallery on your other devices.',
    syncOffline: 'Offline. Syncs when you’re back online.', syncOn: 'Connected', syncPaused: 'Paused: sign in again to keep syncing.',
    syncReconnect: 'Reconnect', syncSetup: 'Open the gallery once on this device to choose where it lives; then it syncs.',
    syncSignInFail: 'Couldn’t sign in', syncTryAgain: 'Getting Google’s sign-in ready. Tap again in a moment.', syncing: 'Syncing…',
    syncBoardUpdated: 'Updated from another device',
    tAddedBoards: 'Added {n} scenes', tAddedNone: 'Those scenes are already in the gallery',
    tBackedUp: 'Gallery backed up to “{t}”', tBackedUpDl: 'Gallery backup “{t}” saved to Downloads', tBackupCancel: 'Backup cancelled',
    tBackupNudge: '{n} scenes aren’t in a backup yet. Back them up now?', tBackupReady: 'The backup is ready.', tCopyReady: 'Your copy for Files is ready',
    tNoChanges: 'Nothing has changed since the last backup', tRestoreBad: 'This is not a Chemistry Lab gallery backup.',
    tRestoreBadStickers: 'This is not a Chemistry Lab sticker backup.', tRestoreFirst: 'Choose where the gallery lives first, then restore the backup.',
    tRestored: 'Scenes restored: {n}.', tRestoredKept: 'Kept beside a scene of the same name: {n}.', tRestoredNone: 'Everything in this backup is already in the gallery.',
    tSaveFail: 'Could not save the file', tSavedGallery: 'Saved to gallery', tStickerSaved: 'Sticker saved. Type its name.',
  };
  WB.t = (k, vars) => {
    let s = EN[k] ?? k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  };
  WB.lang = () => 'en';
})();

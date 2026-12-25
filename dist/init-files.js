import path from 'node:path';
export const NOTES_FILENAME = 'notes.md';
export const UPDATES_FOLDER = 'updates';
/** A card `<name>.md` keeps its notes and contributions beside it, because `<name>/` may be a scope folder. */
function sidecar(file, name) {
    return `${file.slice(0, -'.md'.length)}.${name}`;
}
/** The file whose frontmatter holds the init's state. */
export function ledgerFile(init) {
    return init.shape === 'file' ? init.dir : path.join(init.dir, 'ledger.md');
}
export function notesFile(init) {
    return init.shape === 'file' ? sidecar(init.dir, NOTES_FILENAME) : path.join(init.dir, NOTES_FILENAME);
}
export function updatesFolder(init) {
    return init.shape === 'file' ? sidecar(init.dir, UPDATES_FOLDER) : path.join(init.dir, UPDATES_FOLDER);
}
/** Every path the init owns; the first always exists. */
export function ownedPaths(init) {
    return init.shape === 'file' ? [init.dir, notesFile(init), updatesFolder(init)] : [init.dir];
}
//# sourceMappingURL=init-files.js.map
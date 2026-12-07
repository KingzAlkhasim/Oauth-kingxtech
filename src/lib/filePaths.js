// Path helpers for choosing where uploaded or moved files go inside a project.

export const baseName = (path) => path.split('/').pop();
export const parentDir = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const joinPath = (dir, name) => (dir ? `${dir}/${name}` : name);
export const movedPath = (src, destDir) => joinPath(destDir, baseName(src));

/** Every folder in the project, sorted, including folders that only exist as a parent of a file. */
export function folderPaths(files) {
  const out = new Set();
  for (const f of files || []) {
    if (f.is_folder) out.add(f.path);
    const parts = f.path.split('/');
    for (let i = 1; i < parts.length; i++) out.add(parts.slice(0, i).join('/'));
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}

/** A file or folder cannot move into itself, into its own subfolder, or to where it already is. */
export function canMoveInto(src, isFolder, destDir) {
  if (destDir === parentDir(src)) return false;
  if (isFolder && (destDir === src || destDir.startsWith(`${src}/`))) return false;
  return true;
}

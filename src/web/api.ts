import { backend } from './backend';

// The editor's backend: the local server, or (in the web version) the in-browser implementation.
// Components import `api` and the URL helpers from here and never care which one it is.

export * from './backend/types';

export const api = backend;

export const isBrowserBackend = backend.kind === 'browser';

export const shelfPreviewUrl = (path: string) => backend.shelfPreviewUrl(path);

export const thumbUrl = (assetId: string, size: 's' | 'm' = 's') => backend.thumbUrl(assetId, size);

export const downloadUrl = (url: string) => backend.downloadUrl(url);

/** A photo as it shows in a frame: its thumbnail, or with an effect on it (cut paper, halftone…) where the backend can make one. */
export const photoUrl = (assetId: string, size: 's' | 'm', art?: import('../core').PhotoArt) =>
  art && backend.supports.art ? backend.artUrl(assetId, size, art) : thumbUrl(assetId, size);

export const savedThumbUrl = (id: string) => backend.savedThumbUrl(id);
export const savedFileUrl = (id: string) => backend.savedFileUrl(id);

/** What this backend can do beyond the shared editor (the web version has no image server). */
export const supports = backend.supports;

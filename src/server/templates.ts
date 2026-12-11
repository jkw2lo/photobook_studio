import { cleanOptions, type SavedTemplate } from '../core';
import type { Store } from './db';

// Book templates of your own, kept with the app's settings so every book can use them.

const KEY = 'my_templates';

export function listTemplates(store: Store): SavedTemplate[] {
  try {
    const raw: unknown = JSON.parse(store.getSetting(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((t) => (t && typeof t.id === 'string' && typeof t.name === 'string' ? [{ id: t.id, name: t.name, options: cleanOptions(t.options) }] : []));
  } catch {
    return [];
  }
}

export function saveTemplates(store: Store, list: SavedTemplate[]) {
  store.setSetting(KEY, JSON.stringify(list));
}

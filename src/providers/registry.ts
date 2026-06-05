import type { Provider, ProviderId } from './types';
import type { AdapterKind } from '../config/types';
import {
  loadAllProviders,
  loadProviderById,
  listAllProviderDefinitions,
  filterByAdapter,
} from '../config/load';

let cached: Provider[] | undefined;

export async function listProviders(adapter?: AdapterKind): Promise<Provider[]> {
  if (!cached) cached = await loadAllProviders();
  return filterByAdapter(cached, adapter);
}

export async function getProvider(id: ProviderId): Promise<Provider> {
  const p = await loadProviderById(id);
  if (!p) throw new Error(`provider not available: ${id}`);
  return p;
}

export async function resolveProviders(
  requested: string | string[],
  adapter?: AdapterKind,
): Promise<Provider[]> {
  const all = await listProviders(adapter);
  const ids = (Array.isArray(requested) ? requested : [requested]).flatMap((s) => s.split(','));
  if (ids.includes('all')) return all;
  const resolved: Provider[] = [];
  for (const id of ids) {
    const p = all.find((x) => x.id === id) ?? (await loadProviderById(id));
    if (p) resolved.push(p);
  }
  return resolved;
}

export { listAllProviderDefinitions };

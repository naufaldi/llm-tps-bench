import { listAllProviderDefinitions } from '../../providers/registry';
import { isCursorSdkLoaded } from '../../providers/cursor-sdk';

export async function runProviders(doctor: boolean): Promise<void> {
  const defs = await listAllProviderDefinitions();
  console.log('Configured providers:\n');
  console.log(padRow(['ID', 'Adapter', 'Model', 'Available']));
  console.log(padRow(['──', '───────', '─────', '─────────']));
  for (const { provider, available } of defs) {
    console.log(
      padRow([
        provider.id,
        provider.adapter,
        provider.defaultModel,
        available ? 'yes' : 'no',
      ]),
    );
  }
  if (doctor) {
    console.log('\nDoctor: built-in presets loaded. Custom config.yaml parsing not yet implemented.');
    const sdkLoaded = await isCursorSdkLoaded();
    console.log(`  cursor-sdk: ${sdkLoaded ? '@cursor/sdk loaded' : '@cursor/sdk missing (install to enable)'}`);
    const missing = defs.filter((d) => !d.available);
    if (missing.length > 0) {
      console.log('\nUnavailable (set env key or auth file):');
      for (const { provider } of missing) {
        console.log(`  - ${provider.id} (${provider.adapter})`);
      }
    }
  }
}

function padRow(cols: string[]): string {
  const widths = [16, 20, 18, 10];
  return cols.map((c, i) => c.padEnd(widths[i]!)).join(' ');
}

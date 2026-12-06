/**
 * Operator entry for EC-WA-VOICE-1 clip rendering.
 * The API server does not run this and has no TTS key.
 *
 *   pnpm exec tsx tools/wa-voice/render.ts --plan-only
 *   ELEVENLABS_TTS_API_KEY=… pnpm exec tsx tools/wa-voice/render.ts
 */
import { main } from '../../apps/api/src/whatsapp/voice/render-cli';

main().then((code) => process.exit(code)).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

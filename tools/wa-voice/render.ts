/**
 * Operator entry for EC-WA-VOICE-1 clip rendering.
 * The API server does not run this and has no TTS key.
 *
 *   pnpm exec tsx tools/wa-voice/render.ts --plan-only
 *   ELEVENLABS_TTS_API_KEY=… pnpm exec tsx tools/wa-voice/render.ts
 */
import { main, type RenderEnv } from '../../apps/api/src/whatsapp/voice/render-cli';

const env: RenderEnv = {
  ELEVENLABS_TTS_MODEL: process.env.ELEVENLABS_TTS_MODEL,
  EC_VOICE_ID_HI: process.env.EC_VOICE_ID_HI,
  ELEVENLABS_TTS_API_KEY: process.env.ELEVENLABS_TTS_API_KEY,
  ELEVENLABS_API_BASE_URL: process.env.ELEVENLABS_API_BASE_URL,
  WA_VOICE_CLIP_BASE_URL: process.env.WA_VOICE_CLIP_BASE_URL,
  WA_VOICE_S3_BUCKET: process.env.WA_VOICE_S3_BUCKET,
  WA_VOICE_S3_ENDPOINT: process.env.WA_VOICE_S3_ENDPOINT,
  WA_VOICE_S3_REGION: process.env.WA_VOICE_S3_REGION,
  WA_VOICE_S3_ACCESS_KEY: process.env.WA_VOICE_S3_ACCESS_KEY,
  WA_VOICE_S3_SECRET_KEY: process.env.WA_VOICE_S3_SECRET_KEY,
};

main(process.argv.slice(2), env).then((code) => process.exit(code)).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

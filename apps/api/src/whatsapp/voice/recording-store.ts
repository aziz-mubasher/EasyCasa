import { Injectable, Logger } from '@nestjs/common';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';

import type { ApiConfig } from '../../config';
import { InjectConfig } from '../../config/inject-config.decorator';
import { resolveMinioObjectStorage } from '../../media/object-storage';

/** Private bucket. No public policy and no presigned URL is ever minted here. */
export const CALL_RECORDING_BUCKET = 'ec-call-recordings';

@Injectable()
export class VoiceRecordingStore {
  private readonly log = new Logger(VoiceRecordingStore.name);
  private bucketReady = false;

  constructor(@InjectConfig() private readonly config: ApiConfig) {}

  private client(): S3Client {
    const storage = resolveMinioObjectStorage(this.config);
    return new S3Client({
      endpoint: storage.endpoint,
      region: storage.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: storage.accessKeyId,
        secretAccessKey: storage.secretAccessKey,
      },
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    const client = this.client();
    await this.ensureBucket(client);
    await client.send(new PutObjectCommand({
      Bucket: CALL_RECORDING_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
      ServerSideEncryption: 'AES256',
    }));
  }

  async open(key: string): Promise<{ stream: Readable; contentType: string } | null> {
    const client = this.client();
    try {
      const out = await client.send(new GetObjectCommand({ Bucket: CALL_RECORDING_BUCKET, Key: key }));
      if (!out.Body) return null;
      return {
        stream: out.Body as Readable,
        contentType: out.ContentType || 'application/octet-stream',
      };
    } catch (err) {
      this.log.warn(`recording read failed: ${err instanceof Error ? err.message : 'unknown'}`);
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const client = this.client();
    await client.send(new DeleteObjectCommand({ Bucket: CALL_RECORDING_BUCKET, Key: key }));
  }

  private async ensureBucket(client: S3Client): Promise<void> {
    if (this.bucketReady) return;
    try {
      await client.send(new CreateBucketCommand({ Bucket: CALL_RECORDING_BUCKET }));
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name !== 'BucketAlreadyOwnedByYou' && name !== 'BucketAlreadyExists') {
        this.log.warn(`recording bucket create skipped: ${err instanceof Error ? err.message : 'unknown'}`);
      }
    }
    this.bucketReady = true;
  }
}

export class ElevenLabsConvai {
  constructor(
    private readonly config: Pick<ApiConfig, 'ELEVENLABS_API_KEY' | 'ELEVENLABS_API_BASE_URL'>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async fetchAudio(conversationId: string): Promise<{ bytes: Buffer; contentType: string } | null> {
    const key = this.config.ELEVENLABS_API_KEY.trim();
    if (!key) return null;
    const base = this.config.ELEVENLABS_API_BASE_URL.replace(/\/$/, '');
    const res = await this.fetchFn(`${base}/v1/convai/conversations/${encodeURIComponent(conversationId)}/audio`, {
      headers: { 'xi-api-key': key },
    });
    if (!res.ok) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return { bytes, contentType: res.headers.get('content-type') || 'audio/mpeg' };
  }

  /** True when ElevenLabs confirms the conversation is gone (including 404). */
  async deleteConversation(conversationId: string): Promise<boolean> {
    const key = this.config.ELEVENLABS_API_KEY.trim();
    if (!key) return false;
    const base = this.config.ELEVENLABS_API_BASE_URL.replace(/\/$/, '');
    const res = await this.fetchFn(`${base}/v1/convai/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
      headers: { 'xi-api-key': key },
    });
    return res.ok || res.status === 404;
  }
}

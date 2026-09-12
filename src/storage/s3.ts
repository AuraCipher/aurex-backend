import { Readable } from 'stream';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { FileStore } from './types';
import { storageConfig } from '../config/storage';

let client: S3Client | null = null;

function getClient(): S3Client {
  if (client) return client;

  const cfg = storageConfig.s3;
  const s3Config: Record<string, unknown> = {
    region: cfg.region,
    forcePathStyle: cfg.forcePathStyle,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  };
  if (cfg.endpoint) {
    s3Config.endpoint = cfg.endpoint;
  }
  client = new S3Client(s3Config as any);
  return client;
}

export function createS3Store(): FileStore {
  const cfg = storageConfig.s3;

  return {
    async put(key: string, data: Buffer, contentType?: string): Promise<string> {
      await getClient().send(new PutObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
        Body: data,
        ContentType: contentType || 'application/octet-stream',
      }));
      return key;
    },

    async get(key: string): Promise<Readable> {
      const response = await getClient().send(new GetObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
      }));
      return response.Body as Readable;
    },

    async delete(key: string): Promise<void> {
      await getClient().send(new DeleteObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
      }));
    },

    async exists(key: string): Promise<boolean> {
      try {
        await getClient().send(new HeadObjectCommand({
          Bucket: cfg.bucket,
          Key: key,
        }));
        return true;
      } catch {
        return false;
      }
    },

    async url(key: string): Promise<string> {
      const command = new GetObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
      });
      return getSignedUrl(getClient(), command, { expiresIn: 3600 });
    },
  };
}

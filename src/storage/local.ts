import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { FileStore } from './types';
import { storageConfig } from '../config/storage';

export function createLocalStore(): FileStore {
  const basePath = path.resolve(storageConfig.local.path);

  return {
    async put(key: string, data: Buffer): Promise<string> {
      const filePath = path.join(basePath, key);
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, data);
      return key;
    },

    async get(key: string): Promise<Readable> {
      const filePath = path.join(basePath, key);
      if (!fs.existsSync(filePath)) {
        throw new Error(`File not found: ${key}`);
      }
      return fs.createReadStream(filePath);
    },

    async delete(key: string): Promise<void> {
      const filePath = path.join(basePath, key);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    },

    async exists(key: string): Promise<boolean> {
      return fs.existsSync(path.join(basePath, key));
    },

    async url(key: string): Promise<string> {
      return `${storageConfig.local.baseUrl}/${key}`;
    },
  };
}

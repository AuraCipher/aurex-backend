import { Readable } from 'stream';

export interface FileStore {
  put(key: string, data: Buffer, contentType?: string): Promise<string>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  url(key: string): Promise<string>;
}

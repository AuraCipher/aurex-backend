import { FileStore } from './types';
import { storageConfig } from '../config/storage';
import { createLocalStore } from './local';
import { createS3Store } from './s3';

let instance: FileStore | null = null;

export function getStorage(): FileStore {
  if (instance) return instance;

  switch (storageConfig.provider) {
    case 's3':
      instance = createS3Store();
      break;
    case 'local':
    default:
      instance = createLocalStore();
      break;
  }

  return instance;
}

export type { FileStore } from './types';

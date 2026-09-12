export const storageConfig = {
  provider: process.env.STORAGE_PROVIDER || 'local',

  local: {
    path: process.env.LOCAL_STORAGE_PATH || './uploads',
    baseUrl: process.env.STORAGE_BASE_URL || 'http://localhost:9000/files',
  },

  s3: {
    bucket: process.env.S3_BUCKET || '',
    region: process.env.S3_REGION || 'us-east-1',
    endpoint: process.env.S3_ENDPOINT || '',
    accessKeyId: process.env.S3_ACCESS_KEY || '',
    secretAccessKey: process.env.S3_SECRET_KEY || '',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    publicBaseUrl: process.env.STORAGE_BASE_URL || '',
  },
} as const;

export type StorageProvider = typeof storageConfig.provider;

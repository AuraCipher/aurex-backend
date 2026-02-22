import { config as conf } from "dotenv";

conf();

const _config = {
    port: process.env.PORT,
    database_url: process.env.DATABASE_URL as string,
    nodeEnv: process.env.NODE_ENV
}

export const config = Object.freeze(_config);
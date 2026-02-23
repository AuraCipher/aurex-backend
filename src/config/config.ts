import { config as conf } from "dotenv";

conf();

const _config = {
    port: process.env.PORT,
    database_url: process.env.DATABASE_URL as string,
    nodeEnv: process.env.NODE_ENV,
    jwt_secret: process.env.JWT_SECCRET,
    cookie_secret: process.env.COOKIE_SECRET
}

export const config = Object.freeze(_config);
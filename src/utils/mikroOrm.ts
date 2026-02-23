import { MikroORM } from "@mikro-orm/core";
import { PostgreSqlDriver } from "@mikro-orm/postgresql";
import { User } from "../models/User";
import { config } from "../config/config";


export const initORM = async (): Promise<MikroORM<PostgreSqlDriver>> => {
  const orm = await MikroORM.init<PostgreSqlDriver>({
    entities: [User],
    clientUrl: config.database_url,
    debug: true,
  });

  return orm;
};
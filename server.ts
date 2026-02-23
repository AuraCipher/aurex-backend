import app from "./src/app";
import dotenv from "dotenv";
import { config } from "./src/config/config";
import { testDatabaseConnection } from "./src/config/database"
import { initORM } from "./src/utils/mikroOrm";

dotenv.config();

const startServer = async () => {
  try{
    await testDatabaseConnection();
    console.log("Database connection successful");

    const orm = await initORM();
    app.locals.orm = orm;


  const PORT = config.port || 9000;
  app.listen(PORT, () => {
    console.log("Starting Aurex Server..............")
    console.log(`Server running on http://localhost:${PORT}`);
    console.log("The server is currently in ", config.nodeEnv,"mode.");
  });
  }catch (error) {
    console.error("Error starting server:", error); 
    process.exit(1);
  }
};

startServer();
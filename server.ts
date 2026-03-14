import app from "./src/app";
import dotenv from "dotenv";
import { config } from "./src/config/config";
import { testDatabaseConnection } from "./src/config/database"
dotenv.config();

const startServer = async () => {
  try{
    await testDatabaseConnection();
    console.log("Database connection successful");

  const PORT = config.port || 9000;
  app.listen(PORT, () => {
    console.log('');
    console.log('╔══════════════════════════════════════╗');
    console.log('║       AUREX BACKEND — RUNNING        ║');
    console.log(`║       Port: ${PORT}                       ║`);
    console.log(`║       Mode: ${config.nodeEnv || 'development'}                ║`);
    console.log('╚══════════════════════════════════════╝');
    console.log('');
    console.log('📡 Listening for requests...');
    console.log('');
  });
  }catch (error) {
    console.error("Error starting server:", error); 
    process.exit(1);
  }
};

startServer();
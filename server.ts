import express from "express"
import dotenv from "dotenv";
import cors from "cors";
import homeRouter from "./src/routes/homeRoute";
import { config } from "./src/config/config";
import { testDatabaseConnection } from "./src/config/database"

const app = express();
dotenv.config();
app.use(cors());
app.use(express.json())
app.use("/", homeRouter)


const startServer = async () => {
  try{
    await testDatabaseConnection();
    console.log("Database connection successful");

  const PORT = config.port || 9000;
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log("Environment:", config.nodeEnv);
  });
  }catch (error) {
    console.error("Error starting server:", error); 
    process.exit(1);
  };
};

startServer();
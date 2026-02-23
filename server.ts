import app from "./src/app";
import dotenv from "dotenv";
import { config } from "./src/config/config";
import { testDatabaseConnection } from "./src/config/database"

dotenv.config();

app.get("/health", (req, res)=>{
    res.json({
        status: "ok",
        message: "Aurex Backend health Excellent"
    });
});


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
  }
};

startServer();
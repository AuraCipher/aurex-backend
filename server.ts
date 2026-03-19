import app from "./src/app";
import dotenv from "dotenv";
import { config } from "./src/config/config";
import { testDatabaseConnection } from "./src/config/database"
dotenv.config();

const startServer = async () => {
  try{
    await testDatabaseConnection();
    console.log("Database connection successful");

    const RESET = '\x1b[0m';
    const BOLD = '\x1b[1m';
    const RED = '\x1b[31m';
    const ORANGE = '\x1b[33m';
    const BLUE = '\x1b[34m';
    const CYAN = '\x1b[36m';
    const GREEN = '\x1b[32m';
    const MAGENTA = '\x1b[35m';
    const WHITE = '\x1b[37m';

    const PORT = config.port || 9000;
    app.listen(PORT, () => {
      console.log(`
${BOLD}${RED}
    ___    __  ______  _______  _  __
   /   |  / / / / __ \\/ ____/ |/ |/ /
  / /| | / / / / /_/ / __/  |   / /
 / ___ |/ /_/ / _, _/ /___ /   /
/_/  |_|\\____/_/ |_/_____//_/|_/
${RESET}
${BOLD}${CYAN}╔════════════════════════════════════════════╗${RESET}
${BOLD}${CYAN}║${RESET}  ${BOLD}${ORANGE}AUREX BACKEND${RESET}  ${WHITE}—${RESET}  ${GREEN}RUNNING${RESET}                ${BOLD}${CYAN}║${RESET}
${BOLD}${CYAN}║${RESET}  ${WHITE}Port    :${RESET}  ${MAGENTA}${PORT}${RESET}                             ${BOLD}${CYAN}║${RESET}
${BOLD}${CYAN}║${RESET}  ${WHITE}Mode    :${RESET}  ${ORANGE}${config.nodeEnv || 'development'}${RESET}                        ${BOLD}${CYAN}║${RESET}
${BOLD}${CYAN}║${RESET}  ${WHITE}Database:${RESET}  ${GREEN}connected ✓${RESET}                       ${BOLD}${CYAN}║${RESET}
${BOLD}${CYAN}║${RESET}  ${WHITE}AI Model:${RESET}  ${BLUE}llama-3.3-70b-versatile${RESET}            ${BOLD}${CYAN}║${RESET}
${BOLD}${CYAN}╚════════════════════════════════════════════╝${RESET}
${BOLD}${BLUE}📡 Listening for requests...${RESET}
`);
    });
  }catch (error) {
    console.error("Error starting server:", error); 
    process.exit(1);
  }
};

startServer();
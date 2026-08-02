import app from "./src/app";
import dotenv from "dotenv";
import https from "https";
import { config } from "./src/shared/config/config";
import { testDatabaseConnection } from "./src/shared/db/pool"
import { loadMtlsServerCerts, loadMtlsClientCert } from "./src/shared/mtls/certs";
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
    const DIM = '\x1b[2m';

    const PORT = config.port || 9000;
    app.listen(Number(PORT), "0.0.0.0", () => {
      const art = `${BOLD}${RED}    ___   __  ______  _______  __
   /   | / / / / __ \\/ ____/ |/ /
  / /| |/ / / / /_/ / __/  |   /
 / ___ / /_/ / _, _/ /___ /   |
/_/  |_\\____/_/ |_/_____//_/|_|${RESET}`;

      const titleText = "🚀 AUREX BACKEND — RUNNING";

      const details = [
        { key: "Port", val: PORT.toString(), color: MAGENTA },
        { key: "Mode", val: config.nodeEnv || "development", color: ORANGE },
        { key: "Database", val: "connected ✓", color: GREEN },
        { key: "AI Model", val: "llama-3.3-70b-versatile", color: BLUE },
      ];

      let maxLen = titleText.length;
      details.forEach(d => {
        maxLen = Math.max(maxLen, 12 + d.val.length);
      });

      const w = maxLen + 4; // Total inner width
      const topBorder = `${DIM}${CYAN}╭${'─'.repeat(w)}╮${RESET}`;
      const midBorder = `${DIM}${CYAN}├${'─'.repeat(w)}┤${RESET}`;
      const botBorder = `${DIM}${CYAN}╰${'─'.repeat(w)}╯${RESET}`;

      const titleLine = `${DIM}${CYAN}│${RESET}  ${BOLD}${WHITE}${titleText}${RESET}${' '.repeat(w - titleText.length - 2)}${DIM}${CYAN}│${RESET}`;

      const detailLines = details.map(d => {
        const keyPad = d.key.padEnd(10);
        const valPad = d.val.padEnd(w - 16);
        return `${DIM}${CYAN}│${RESET}  ${DIM}${keyPad}${RESET}: ${d.color}${valPad}${RESET}  ${DIM}${CYAN}│${RESET}`;
      });

      console.log(`\n${art}\n\n${topBorder}\n${titleLine}\n${midBorder}\n${detailLines.join('\n')}\n${botBorder}\n${BOLD}${BLUE}📡 Listening for requests...${RESET}\n`);
    });

    // Internal HTTPS listener — service-to-service calls with mutual TLS.
    // Public HTTP on 9000 stays unchanged; this separate listener enforces
    // mTLS (requestCert + rejectUnauthorized) for the AI service.
    const MTLS_PORT = config.mtls_internal_port;
    try {
      const mtlsCerts = loadMtlsServerCerts();
      loadMtlsClientCert();
      const mtlsServer = https.createServer(
        {
          key: mtlsCerts.key,
          cert: mtlsCerts.cert,
          ca: mtlsCerts.ca,
          requestCert: true,
          rejectUnauthorized: true,
        },
        app
      );
      mtlsServer.listen(MTLS_PORT, "127.0.0.1", () => {
        console.log(`[mTLS] Internal HTTPS listener on 127.0.0.1:${MTLS_PORT} (mutual TLS enforced)`);
      });
    } catch (mtlsError) {
      // loadMtlsServerCerts is fail-loud — refuse to boot without mTLS.
      console.error("[mTLS] Failed to start internal HTTPS listener:", mtlsError);
      process.exit(1);
    }
  }catch (error) {
    console.error("Error starting server:", error); 
    process.exit(1);
  }
};

startServer();
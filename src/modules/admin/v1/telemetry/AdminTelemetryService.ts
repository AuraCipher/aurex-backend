import { pool } from "../../../../shared/db/pool";
import os from "os";
import { getRequiredEnv } from "../../../../shared/config/config";
import { mtlsFetch } from "../../../../shared/mtls/httpClient";

export const getSystemTelemetry = async () => {
  // 1. Database Connections
  const dbConnections = await pool.query("SELECT count(*) FROM pg_stat_activity");
  const maxConnections = await pool.query("show max_connections");
  const activeCount = parseInt(dbConnections.rows[0].count);
  const maxCount = parseInt(maxConnections.rows[0].max_connections);
  const dbLoad = (activeCount / maxCount) * 100;

  // 2. AI Service Latency
  let aiLatency = 0;
  try {
    const aiUrl = getRequiredEnv("AI_SERVICE_URL") + "/health";
    const start = Date.now();
    const response = await mtlsFetch(aiUrl);
    if (response.ok) {
      aiLatency = Date.now() - start;
    }
  } catch (error) {
    aiLatency = -1; // Service down
  }

  // 3. System Metrics
  const loads = os.loadavg();
  const cpuLoad = (loads[0] || 0) * 10; // Simple approximation
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const memUsage = ((totalMem - freeMem) / totalMem) * 100;

  return {
    db_link_load: Math.min(dbLoad * 10, 100).toFixed(1), // Scaled for HUD visualization
    ai_svc_latency: aiLatency,
    cpu_usage: cpuLoad.toFixed(1),
    memory_usage: memUsage.toFixed(1),
    uptime: os.uptime()
  };
};

export const getAdminStats = async () => {
  const usersCount = await pool.query("SELECT COUNT(*) FROM users");
  const notesCount = await pool.query("SELECT COUNT(*) FROM notes");
  const vaultsCount = await pool.query("SELECT COUNT(*) FROM vaults");
  const passwordsCount = await pool.query("SELECT COUNT(*) FROM passwords");

  return {
    users: parseInt(usersCount.rows[0].count),
    notes: parseInt(notesCount.rows[0].count),
    vaults: parseInt(vaultsCount.rows[0].count),
    passwords: parseInt(passwordsCount.rows[0].count),
  };
};

export const getRegistrationTrends = async (days: number = 30) => {
  const query = `
    SELECT DATE_TRUNC('day', created_at) as date, COUNT(*) as count
    FROM users
    WHERE created_at >= NOW() - INTERVAL '1 day' * $1
    GROUP BY date
    ORDER BY date ASC
  `;

  const { rows } = await pool.query(query, [days]);
  return rows;
};

export const getVoiceVerificationStats = async () => {
  const query = `
    SELECT
      COUNT(*) FILTER (WHERE success = true) as success_count,
      COUNT(*) FILTER (WHERE success = false) as failure_count
    FROM voice_attempts
    WHERE attempted_at >= NOW() - INTERVAL '30 days'
  `;

  const { rows } = await pool.query(query);
  return {
    success: parseInt(rows[0].success_count),
    failure: parseInt(rows[0].failure_count),
  };
};

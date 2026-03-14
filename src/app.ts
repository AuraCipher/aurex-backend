import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { config } from "./config/config";
import routes from "./routes";
import globalErrorHandler from "./middlewares/globalErrorHandler";

const app = express();
app.use(express.json());

// Log all HTTP requests in development
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

// Log request bodies in development (sanitize sensitive fields)
if (process.env.NODE_ENV !== 'production') {
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.body && Object.keys(req.body).length > 0) {
      const sanitized = { ...req.body };
      if (sanitized.password) sanitized.password = '[REDACTED]';
      if (sanitized.confirmPassword) sanitized.confirmPassword = '[REDACTED]';
      if (sanitized.token) sanitized.token = '[REDACTED]';
      console.log(`📥 ${req.method} ${req.path} body:`, JSON.stringify(sanitized));
    }
    next();
  });
}

app.use(helmet());

app.use(cors({
    origin: config.cors_origin,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(routes)
app.use(globalErrorHandler);


export default app;
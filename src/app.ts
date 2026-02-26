import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config/config";
import routes from "./routes";
import globalErrorHandler from "./middlewares/globalErrorHandler";

const app = express();
app.use(helmet());
app.use(express.json());

app.use(cors({
    origin: config.cors_origin,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(routes)
app.use(globalErrorHandler);


export default app;
import "reflect-metadata";
import express from "express";
import cors from "cors";
import routes from "./routes";
import globalErrorHandler from "./middlewares/globalErrorHandler";

const app = express();

app.use(express.json())
app.use(cors());
app.use(globalErrorHandler)
app.use(routes)


export default app;
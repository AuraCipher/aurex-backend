import express from "express";
import cors from "cors";
import homeRouter from "./routes/Dashboard";

const app = express();

app.use(express.json())
app.use(cors());
app.use("/Dashboard", homeRouter)


export default app;
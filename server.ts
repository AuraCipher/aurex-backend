import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import app from "./src/app";
import { config } from "./src/config/config";


dotenv.config();
app.use(cors());
app.use(express.json());

const PORT = config.port || 9000;

app.get("/health", (req, res)=>{
    res.json({
        status: "ok",
        message: "Aurex Backend is running perfectly"
    });
});

app.get("/", (req, res)=>{
    res.json({
        message: "Wellcome to the home page of the Aurex backend."
    });
});

app.listen(PORT, ()=>{
    console.log(`Server running on http://localhost:${PORT}`);
});

